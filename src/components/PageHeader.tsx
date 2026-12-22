import { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onAdd?: () => void;
  children?: ReactNode;
  /** Extra buttons shown before the add button */
  actions?: ReactNode;
}

/** TopAppBar: white surface with a thin bottom border, back arrow on sub-screens. */
const PageHeader = ({ title, subtitle, showBack, onAdd, actions }: PageHeaderProps) => {
  const navigate = useNavigate();
  const { isRTL } = useLanguage();
  // In RTL the "back" direction points right (arrow_forward)
  const BackIcon = isRTL ? ArrowRight : ArrowLeft;

  return (
    <div className="fixed top-0 left-0 right-0 w-full z-40 bg-card safe-top border-b border-border">
      <div className="flex items-center justify-between gap-2 px-3 py-3 min-h-[3.75rem]">
        {/* Start side: back + title/subtitle */}
        <div className="flex items-center gap-2 min-w-0">
          {showBack && (
            <button
              onClick={() => navigate(-1)}
              aria-label={isRTL ? "رجوع" : "Back"}
              className="w-10 h-10 shrink-0 rounded-full hover:bg-surface-low flex items-center justify-center text-foreground"
            >
              <BackIcon className="w-6 h-6" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-foreground truncate leading-tight">{title}</h1>
            {subtitle && (
              <p className="text-xs text-muted-foreground truncate mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>

        {/* End side: extra actions + add button */}
        {(actions || onAdd) && (
        <div className="flex items-center gap-2 shrink-0">
        {actions}
        {onAdd && (
          <button
            onClick={onAdd}
            aria-label={isRTL ? "إضافة" : "Add"}
            className="w-10 h-10 shrink-0 rounded-xl bg-primary flex items-center justify-center text-primary-foreground shadow-sm"
          >
            <Plus className="w-5 h-5" />
          </button>
        )}
        </div>
        )}
      </div>
    </div>
  );
};

export default PageHeader;
