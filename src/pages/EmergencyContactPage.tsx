import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronDown, Phone, MessageCircle, User, Search } from "lucide-react";
import { store } from "@/lib/store";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { countryOptions, splitPhone, joinPhone, isPlausiblePhone, type CountryOption } from "@/lib/phone";
import type { EmergencyContact } from "@/types";

const EmergencyContactPage = () => {
  const navigate = useNavigate();
  const { isRTL } = useLanguage();
  const settings = store.getSettings();
  const saved = settings.emergencyContact;

  const countries = useMemo(() => countryOptions(isRTL ? "ar" : "en"), [isRTL]);
  const otherNames = useMemo(() => {
    const m = new Map<string, string>();
    countryOptions(isRTL ? "en" : "ar").forEach((c) => m.set(c.iso, c.name));
    return m;
  }, [isRTL]);

  const initial = splitPhone(saved?.phone || "", saved?.country);
  const [name, setName] = useState(saved?.name || "");
  const [method, setMethod] = useState<EmergencyContact["method"]>(saved?.method || "whatsapp");
  const [iso, setIso] = useState<string | undefined>(initial.iso);
  const [national, setNational] = useState(initial.national);
  // A new contact gets the missed-dose alert on; an existing one keeps its choice.
  const [alertOn, setAlertOn] = useState<boolean>(saved ? !!settings.escalationOnMissed : true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selected: CountryOption | undefined = countries.find((c) => c.iso === iso);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\+/, "");
    if (!q) return countries;
    return countries.filter((c) =>
      c.name.toLowerCase().includes(q) ||
      (otherNames.get(c.iso) || "").toLowerCase().includes(q) ||
      c.dial.startsWith(q) ||
      c.iso.toLowerCase() === q
    );
  }, [countries, otherNames, query]);

  const handleSave = () => {
    if (!name.trim() || !national.trim()) {
      toast.error(isRTL ? "يرجى إدخال الاسم ورقم الهاتف" : "Please enter name and phone number");
      return;
    }
    if (!selected) {
      toast.error(isRTL ? "اختر دولة الرقم" : "Choose the number's country");
      return;
    }
    if (!isPlausiblePhone(selected.iso, national)) {
      toast.error(isRTL ? `رقم الهاتف لا يناسب ${selected.name}` : `This number doesn't fit ${selected.name}`);
      return;
    }
    const contact: EmergencyContact = {
      name: name.trim(),
      phone: joinPhone(selected.iso, national),
      country: selected.iso,
      method,
    };
    store.saveSettings({ ...store.getSettings(), emergencyContact: contact, escalationOnMissed: alertOn });
    toast.success(isRTL ? "تم حفظ جهة الاتصال" : "Contact saved");
    navigate("/settings");
  };

  const handleRemove = () => {
    store.saveSettings({ ...store.getSettings(), emergencyContact: undefined, escalationOnMissed: false });
    toast.success(isRTL ? "تم حذف جهة الاتصال" : "Contact removed");
    navigate("/settings");
  };

  const inputCls = "w-full px-4 py-3 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring";

  return (
    <div className="pb-24 overflow-x-hidden">
      <div className="px-4 pt-6 pb-4 flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="p-1">
          <ChevronLeft className={`w-6 h-6 text-foreground ${isRTL ? "rotate-180" : ""}`} />
        </button>
        <h1 className="text-2xl font-bold text-foreground">
          {isRTL ? "جهة اتصال الطوارئ" : "Emergency Contact"}
        </h1>
      </div>

      <div className="px-4 space-y-4">
        <div className="bg-card rounded-2xl border border-border p-5 space-y-1">
          <p className="text-sm text-muted-foreground leading-relaxed">
            {isRTL
              ? "إذا فوّتّ جرعتين متتاليتين، يظهر لك تنبيه في الصفحة الرئيسية وزر يفتح رسالة جاهزة لهذا الشخص على الواتساب أو الرسائل النصية، وأنت من يضغط إرسال. التطبيق لا يرسل شيئاً وحده."
              : "If you miss 2 doses in a row, the Home screen shows an alert with a button that opens a ready WhatsApp or SMS message to this person, and you press send yourself. The app never sends anything on its own."}
          </p>
        </div>

        {/* Name */}
        <div className="bg-card rounded-2xl border border-border p-5">
          <label className="text-base font-bold text-foreground block mb-2">
            <User className="w-4 h-4 inline-block me-2 text-primary" />
            {isRTL ? "اسم الشخص الموثوق" : "Trusted person's name"}
          </label>
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </div>

        {/* Phone */}
        <div className="bg-card rounded-2xl border border-border p-5 space-y-3">
          <label className="text-base font-bold text-foreground block">
            <Phone className="w-4 h-4 inline-block me-2 text-primary" />
            {isRTL ? "رقم الهاتف" : "Phone number"}
          </label>
          <button
            type="button"
            onClick={() => { setQuery(""); setPickerOpen(true); }}
            className={`${inputCls} flex items-center justify-between gap-2 text-start`}
          >
            <span className={selected ? "text-foreground" : "text-muted-foreground"}>
              {selected ? `${selected.flag} ${selected.name}` : (isRTL ? "اختر الدولة" : "Choose country")}
            </span>
            <span className="flex items-center gap-1 text-muted-foreground" dir="ltr">
              {selected ? `+${selected.dial}` : ""}
              <ChevronDown className="w-4 h-4" />
            </span>
          </button>
          <div className="flex gap-2" dir="ltr">
            <span className="px-3 py-3 rounded-xl border border-border bg-muted text-foreground min-w-[4.5rem] text-center">
              {selected ? `+${selected.dial}` : "+"}
            </span>
            <input
              value={national}
              onChange={(e) => setNational(e.target.value.replace(/[^\d\s-]/g, ""))}
              type="tel"
              inputMode="tel"
              dir="ltr"
              className={inputCls}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {isRTL ? "اكتب الرقم بدون رمز الدولة." : "Type the number without the country code."}
          </p>
        </div>

        {/* Method */}
        <div className="bg-card rounded-2xl border border-border p-5">
          <label className="text-base font-bold text-foreground block mb-3">
            {isRTL ? "طريقة التواصل" : "Contact method"}
          </label>
          <div className="flex gap-3">
            {(["whatsapp", "sms"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMethod(m)}
                className={`flex-1 py-3 rounded-xl border text-center font-semibold transition-colors flex items-center justify-center gap-2 ${
                  method === m ? "border-primary bg-chip-active text-chip-active-foreground" : "border-border bg-chip text-chip-foreground"
                }`}
              >
                {m === "whatsapp" ? <MessageCircle className="w-5 h-5" /> : <Phone className="w-5 h-5" />}
                {m === "whatsapp" ? "WhatsApp" : (isRTL ? "رسالة نصية" : "SMS")}
              </button>
            ))}
          </div>
        </div>

        {/* Missed-dose alert */}
        <div className="bg-card rounded-2xl border border-border p-5 flex items-center justify-between gap-3">
          <div className="flex-1">
            <p className="font-semibold text-foreground">{isRTL ? "تنبيه عند تفويت جرعتين" : "Alert after 2 missed doses"}</p>
            <p className="text-sm text-muted-foreground">
              {isRTL ? "يعرض التنبيه وزر الرسالة الجاهزة في الصفحة الرئيسية." : "Shows the alert and the ready-message button on Home."}
            </p>
          </div>
          <button
            onClick={() => setAlertOn(!alertOn)}
            aria-pressed={alertOn}
            className={`w-12 h-7 rounded-full transition-colors relative flex-shrink-0 ${alertOn ? "bg-primary" : "bg-border"}`}
          >
            <span className={`absolute top-0.5 w-6 h-6 rounded-full bg-card shadow transition-all ${alertOn ? "ltr:right-0.5 rtl:left-0.5" : "ltr:left-0.5 rtl:right-0.5"}`} />
          </button>
        </div>

        <button onClick={handleSave} className="w-full py-4 rounded-2xl bg-primary text-primary-foreground font-bold text-lg">
          {isRTL ? "حفظ" : "Save"}
        </button>

        {saved && (
          <button onClick={handleRemove} className="w-full py-3 rounded-2xl border border-destructive text-destructive font-medium">
            {isRTL ? "حذف جهة الاتصال" : "Remove contact"}
          </button>
        )}
      </div>

      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent className="max-w-md max-h-[85vh] flex flex-col" dir={isRTL ? "rtl" : "ltr"}>
          <DialogHeader><DialogTitle>{isRTL ? "اختر الدولة" : "Choose country"}</DialogTitle></DialogHeader>
          <div className="relative">
            <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 ltr:left-3 rtl:right-3 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isRTL ? "ابحث باسم الدولة أو الرمز" : "Search by country or code"}
              className={`${inputCls} ltr:pl-9 rtl:pr-9`}
              autoFocus
            />
          </div>
          <div className="overflow-y-auto -mx-2 flex-1 min-h-0">
            {filtered.map((c) => (
              <button
                key={c.iso}
                onClick={() => { setIso(c.iso); setPickerOpen(false); }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-start hover:bg-muted ${c.iso === iso ? "bg-muted font-semibold" : ""}`}
              >
                <span className="text-foreground">{c.flag} {c.name}</span>
                <span className="text-muted-foreground" dir="ltr">+{c.dial}</span>
              </button>
            ))}
            {filtered.length === 0 && (
              <p className="text-center text-sm text-muted-foreground py-6">{isRTL ? "لا توجد نتائج" : "No results"}</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default EmergencyContactPage;
