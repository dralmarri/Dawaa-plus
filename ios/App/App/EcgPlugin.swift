import Foundation
import Capacitor
import HealthKit

/// Bridge view controller that registers the app's own native plugins.
class DawaaBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(EcgPlugin())
    }
}

/// Read-only access to the electrocardiograms (ECG) that Apple Watch saves in
/// the Health app. Nothing is ever written to Health.
@objc(EcgPlugin)
public class EcgPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "EcgPlugin"
    public let jsName = "Ecg"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getElectrocardiograms", returnType: CAPPluginReturnPromise),
    ]

    private let healthStore = HKHealthStore()
    private let isoFormatter: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
    }

    /// Shows the Health permission sheet (once). HealthKit never tells an app
    /// whether read access was granted, so `shown` only means the request ran.
    @objc func requestAuthorization(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["shown": false])
            return
        }
        let readTypes: Set<HKObjectType> = [HKObjectType.electrocardiogramType()]
        healthStore.requestAuthorization(toShare: nil, read: readTypes) { success, error in
            if let error = error {
                call.reject(error.localizedDescription)
                return
            }
            call.resolve(["shown": success])
        }
    }

    /// Options: days (default 30), limit (default 50), waveforms = how many of
    /// the newest recordings include their voltage trace (default 3), and
    /// waveformHz = the rate the trace is thinned to (default 128 Hz).
    @objc func getElectrocardiograms(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["readings": []])
            return
        }
        let days = max(1, call.getInt("days") ?? 30)
        let limit = max(1, call.getInt("limit") ?? 50)
        let waveformCount = max(0, call.getInt("waveforms") ?? 3)
        let targetHz = max(16.0, call.getDouble("waveformHz") ?? 128.0)

        let start = Calendar.current.date(byAdding: .day, value: -days, to: Date())
        let predicate = HKQuery.predicateForSamples(withStart: start, end: nil, options: [])
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)

        let query = HKSampleQuery(
            sampleType: HKObjectType.electrocardiogramType(),
            predicate: predicate,
            limit: limit,
            sortDescriptors: [sort]
        ) { [weak self] _, samples, error in
            guard let self = self else { return }
            if let error = error {
                call.reject(error.localizedDescription)
                return
            }
            let ecgs = (samples as? [HKElectrocardiogram]) ?? []
            var readings = ecgs.map { self.describe($0) }
            let withTrace = Array(ecgs.prefix(waveformCount))
            if withTrace.isEmpty {
                call.resolve(["readings": readings])
                return
            }

            let group = DispatchGroup()
            let lock = NSLock()
            var traces: [Int: (values: [Double], hz: Double)] = [:]
            for (index, ecg) in withTrace.enumerated() {
                group.enter()
                self.loadTrace(ecg, targetHz: targetHz) { values, hz in
                    lock.lock()
                    traces[index] = (values, hz)
                    lock.unlock()
                    group.leave()
                }
            }
            group.notify(queue: .global(qos: .userInitiated)) {
                for (index, trace) in traces where !trace.values.isEmpty {
                    readings[index]["voltages"] = trace.values
                    readings[index]["voltageHz"] = trace.hz
                }
                call.resolve(["readings": readings])
            }
        }
        healthStore.execute(query)
    }

    private func describe(_ ecg: HKElectrocardiogram) -> [String: Any] {
        var out: [String: Any] = [
            "id": ecg.uuid.uuidString,
            "startDate": isoFormatter.string(from: ecg.startDate),
            "endDate": isoFormatter.string(from: ecg.endDate),
            "classification": classificationName(ecg.classification),
            "symptomsStatus": symptomsName(ecg.symptomsStatus),
            "numberOfVoltageMeasurements": ecg.numberOfVoltageMeasurements,
            "sourceName": ecg.sourceRevision.source.name,
        ]
        if let hr = ecg.averageHeartRate {
            out["averageHeartRate"] = hr.doubleValue(for: HKUnit.count().unitDivided(by: .minute()))
        }
        if let freq = ecg.samplingFrequency {
            out["samplingFrequency"] = freq.doubleValue(for: .hertz())
        }
        return out
    }

    /// Reads the Lead I–like trace in microvolts, keeping every n-th value so
    /// the trace is about `targetHz` samples per second.
    private func loadTrace(_ ecg: HKElectrocardiogram, targetHz: Double,
                           completion: @escaping ([Double], Double) -> Void) {
        let sourceHz = ecg.samplingFrequency?.doubleValue(for: .hertz()) ?? 512.0
        let step = max(1, Int((sourceHz / targetHz).rounded()))
        let effectiveHz = sourceHz / Double(step)
        var values: [Double] = []
        values.reserveCapacity(ecg.numberOfVoltageMeasurements / step + 1)
        var index = 0
        var finished = false
        let microvolts = HKUnit.voltUnit(with: .micro)

        let query = HKElectrocardiogramQuery(ecg) { _, result in
            switch result {
            case .measurement(let measurement):
                if index % step == 0,
                   let q = measurement.quantity(for: .appleWatchSimilarToLeadI) {
                    values.append((q.doubleValue(for: microvolts) * 10).rounded() / 10)
                }
                index += 1
            case .done:
                if !finished { finished = true; completion(values, effectiveHz) }
            case .error:
                if !finished { finished = true; completion(values, effectiveHz) }
            @unknown default:
                break
            }
        }
        healthStore.execute(query)
    }

    private func classificationName(_ c: HKElectrocardiogram.Classification) -> String {
        switch c {
        case .notSet: return "notSet"
        case .sinusRhythm: return "sinusRhythm"
        case .atrialFibrillation: return "atrialFibrillation"
        case .inconclusiveLowHeartRate: return "inconclusiveLowHeartRate"
        case .inconclusiveHighHeartRate: return "inconclusiveHighHeartRate"
        case .inconclusivePoorReading: return "inconclusivePoorReading"
        case .inconclusiveOther: return "inconclusiveOther"
        case .unrecognized: return "unrecognized"
        @unknown default: return "unknown"
        }
    }

    private func symptomsName(_ s: HKElectrocardiogram.SymptomsStatus) -> String {
        switch s {
        case .notSet: return "notSet"
        case .none: return "none"
        case .present: return "present"
        @unknown default: return "unknown"
        }
    }
}
