import { useLocation, useNavigate } from "react-router-dom";
import { Home, Pill, CalendarDays, User } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

const BottomNav = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { isRTL } = useLanguage();

  // Four main destinations: Home, Schedule (dose log), Inventory (medications), Profile (settings)
  const tabs = [
    { path: "/", label: isRTL ? "الرئيسية" : "Home", icon: Home },
    { path: "/history", label: isRTL ? "الجدول" : "Schedule", icon: CalendarDays },
    { path: "/medications", label: isRTL ? "المخزون" : "Inventory", icon: Pill },
    { path: "/settings", label: isRTL ? "الملف الشخصي" : "Profile", icon: User },
  ];

  const isActive = (path: string) => {
    if (path === "/") return location.pathname === "/";
    return location.pathname.startsWith(path);
  };

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-card border-t border-border shadow-[0_-1px_3px_rgba(0,0,0,0.04)] safe-bottom print-hide">
      <div className="max-w-lg mx-auto flex items-center justify-around gap-1 px-2 pt-2 pb-1">
        {tabs.map((tab) => {
          const active = isActive(tab.path);
          return (
            <button
              key={tab.path}
              onClick={() => navigate(tab.path)}
              aria-current={active ? "page" : undefined}
              className="flex flex-col items-center gap-1 flex-1 min-w-0 py-1"
            >
              <span
                className={`flex items-center justify-center h-8 w-14 rounded-full transition-colors ${active ? "bg-primary-fixed" : ""}`}
              >
                <tab.icon
                  className={`w-6 h-6 transition-colors ${active ? "text-primary" : "text-muted-foreground"}`}
                  strokeWidth={active ? 2.4 : 1.8}
                />
              </span>
              <span className={`text-xs truncate max-w-full transition-colors ${active ? "text-primary font-bold" : "text-muted-foreground font-medium"}`}>
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default BottomNav;
