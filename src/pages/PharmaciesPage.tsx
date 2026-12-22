import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { MapPin, Navigation, Phone, Clock, RefreshCw, LocateFixed, Info } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { useLanguage } from "@/contexts/LanguageContext";
import { directionsUrl, embedMapUrl, findNearbyPharmacies, type Pharmacy } from "@/lib/pharmacies";

type Filter = "all" | "open" | "24h";
type Status = "locating" | "loading" | "ready" | "denied" | "error";

const PharmaciesPage = () => {
  const { isRTL, lang } = useLanguage();
  const [status, setStatus] = useState<Status>("locating");
  const [here, setHere] = useState<{ lat: number; lon: number } | null>(null);
  const [list, setList] = useState<Pharmacy[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<Pharmacy | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const ios = Capacitor.getPlatform() === "ios";

  const L = (ar: string, en: string) => (isRTL ? ar : en);

  const load = useCallback(() => {
    abortRef.current?.abort();
    setStatus("locating");
    setSelected(null);
    if (!("geolocation" in navigator)) {
      setStatus("denied");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const point = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        setHere(point);
        setStatus("loading");
        const ctrl = new AbortController();
        abortRef.current = ctrl;
        try {
          const found = await findNearbyPharmacies(point.lat, point.lon, lang, ctrl.signal);
          setList(found);
          setStatus("ready");
        } catch (e) {
          if ((e as Error).name !== "AbortError") setStatus("error");
        }
      },
      (err) => setStatus(err.code === err.PERMISSION_DENIED ? "denied" : "error"),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 5 * 60 * 1000 },
    );
  }, [lang]);

  useEffect(() => {
    load();
    return () => abortRef.current?.abort();
  }, [load]);

  const shown = useMemo(() => {
    if (filter === "open") return list.filter((p) => p.openNow === "open");
    if (filter === "24h") return list.filter((p) => p.alwaysOpen);
    return list;
  }, [list, filter]);

  const mapCenter = selected ?? here;
  const openExternal = (url: string) => window.open(url, "_blank");

  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: L("الكل", "All") },
    { id: "open", label: L("مفتوحة الآن", "Open now") },
    { id: "24h", label: L("على مدار الساعة", "Open 24 hours") },
  ];

  const km = (d: number) =>
    d < 1 ? `${Math.round(d * 1000)} ${L("م", "m")}` : `${d.toFixed(1)} ${L("كم", "km")}`;

  const badge = (p: Pharmacy) => {
    if (p.alwaysOpen)
      return <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-success/15 text-success">{L("24 ساعة", "24 hours")}</span>;
    if (p.openNow === "open")
      return <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-success/15 text-success">{L("مفتوحة الآن", "Open now")}</span>;
    if (p.openNow === "closed")
      return <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-destructive/15 text-destructive">{L("مغلقة الآن", "Closed now")}</span>;
    return <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{L("الساعات غير معروفة", "Hours unknown")}</span>;
  };

  return (
    <div className="pb-28 pt-header overflow-x-hidden">
      <PageHeader
        title={L("الصيدليات القريبة والمناوبة", "Nearby & On-duty Pharmacies")}
        showBack
        actions={
          <button
            onClick={load}
            aria-label={L("تحديث", "Refresh")}
            className="w-10 h-10 rounded-xl bg-surface-low border border-border flex items-center justify-center text-primary"
          >
            <RefreshCw className="w-5 h-5" />
          </button>
        }
      />

      <div className="px-4 pt-4 space-y-4">
        {/* Map */}
        <div className="rounded-2xl overflow-hidden border border-border shadow-sm bg-surface-low h-56 flex items-center justify-center">
          {mapCenter ? (
            <iframe
              key={`${mapCenter.lat},${mapCenter.lon}`}
              title={L("خريطة الصيدليات", "Pharmacies map")}
              src={embedMapUrl(mapCenter, mapCenter, selected ? 0.8 : 2)}
              className="w-full h-full border-0"
              loading="lazy"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 text-muted-foreground">
              <LocateFixed className="w-8 h-8" />
              <span className="text-sm">{L("جارٍ تحديد موقعك…", "Finding your location…")}</span>
            </div>
          )}
        </div>

        {/* Filters */}
        <div className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
          {filters.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`shrink-0 px-4 py-2 rounded-full text-sm font-semibold border transition ${
                filter === f.id ? "bg-primary text-primary-foreground border-primary" : "bg-card text-foreground border-border"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex gap-2 items-start text-xs text-muted-foreground bg-surface-low rounded-xl p-3 border border-border">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <p>
            {L(
              "لا يوجد مصدر مجاني لجدول الصيدليات المناوبة، فنعرض ساعات العمل كما سجّلها مساهمو خرائط OpenStreetMap. قد تكون ناقصة أو قديمة، فاتصل بالصيدلية قبل الذهاب.",
              "There is no free source for on-duty pharmacy rotas, so hours come from OpenStreetMap contributors. They may be missing or out of date, so call the pharmacy before you go.",
            )}
          </p>
        </div>

        {/* States */}
        {(status === "locating" || status === "loading") && (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-muted animate-pulse" />
            ))}
          </div>
        )}

        {status === "denied" && (
          <div className="bg-card rounded-2xl p-5 border border-border shadow-sm text-center space-y-3">
            <MapPin className="w-8 h-8 mx-auto text-muted-foreground" />
            <p className="text-base font-semibold text-foreground">
              {L("لم نتمكن من معرفة موقعك", "We couldn't get your location")}
            </p>
            <p className="text-sm text-muted-foreground">
              {L(
                "اسمح لدواء+ باستخدام الموقع من إعدادات الهاتف، أو ابحث عن صيدلية في تطبيق الخرائط.",
                "Allow Dawaa+ to use your location in your phone's settings, or search for a pharmacy in your maps app.",
              )}
            </p>
            <div className="flex gap-2 justify-center">
              <button onClick={load} className="px-4 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-sm">
                {L("حاول مرة أخرى", "Try again")}
              </button>
              <button
                onClick={() =>
                  openExternal(
                    ios ? "https://maps.apple.com/?q=pharmacy" : "https://www.google.com/maps/search/pharmacy",
                  )
                }
                className="px-4 py-2.5 rounded-xl bg-surface-low border border-border text-primary font-semibold text-sm"
              >
                {L("افتح الخرائط", "Open Maps")}
              </button>
            </div>
          </div>
        )}

        {status === "error" && (
          <div className="bg-card rounded-2xl p-5 border border-border shadow-sm text-center space-y-3">
            <p className="text-base font-semibold text-foreground">
              {L("تعذّر تحميل الصيدليات الآن", "Couldn't load pharmacies right now")}
            </p>
            <button onClick={load} className="px-4 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-sm">
              {L("حاول مرة أخرى", "Try again")}
            </button>
          </div>
        )}

        {status === "ready" && shown.length === 0 && (
          <p className="text-center text-sm text-muted-foreground py-6">
            {list.length === 0
              ? L("لم نجد صيدليات مسجّلة قريبة منك.", "No pharmacies are listed near you.")
              : L("لا توجد صيدليات تطابق هذا الاختيار.", "No pharmacies match this filter.")}
          </p>
        )}

        {status === "ready" && (
          <div className="space-y-3">
            {shown.map((p) => (
              <div
                key={p.id}
                onClick={() => setSelected(p)}
                className={`bg-card rounded-2xl p-4 border shadow-sm cursor-pointer transition ${
                  selected?.id === p.id ? "border-primary" : "border-border"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-base font-bold text-foreground truncate">{p.name}</p>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <span className="text-sm text-muted-foreground flex items-center gap-1">
                        <MapPin className="w-4 h-4" />
                        {km(p.distanceKm)}
                      </span>
                      {badge(p)}
                    </div>
                    {p.openingHours && !p.alwaysOpen && (
                      <p dir="ltr" className="text-xs text-muted-foreground mt-1.5 flex items-center gap-1 truncate">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        {p.openingHours}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex gap-2 mt-3">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      openExternal(directionsUrl(p, ios));
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-sm flex items-center justify-center gap-1.5"
                  >
                    <Navigation className="w-4 h-4" />
                    {L("الاتجاهات", "Directions")}
                  </button>
                  {p.phone && (
                    <a
                      href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}
                      onClick={(e) => e.stopPropagation()}
                      className="flex-1 py-2.5 rounded-xl bg-surface-low border border-border text-primary font-semibold text-sm flex items-center justify-center gap-1.5"
                    >
                      <Phone className="w-4 h-4" />
                      {L("اتصال", "Call")}
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="text-center text-xs text-muted-foreground pt-2">
          {L("بيانات الخرائط", "Map data")} ©{" "}
          <span dir="ltr">OpenStreetMap contributors</span>
        </p>
      </div>
    </div>
  );
};

export default PharmaciesPage;
