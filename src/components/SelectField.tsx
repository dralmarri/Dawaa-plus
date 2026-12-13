interface SelectFieldOption {
  value: string;
  label: string;
}

interface SelectFieldProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectFieldOption[];
  isRTL?: boolean;
  id?: string;
}

const CHEVRON = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E")`;

/**
 * Native dropdown styled like the app's inputs. On iOS it opens the system
 * picker wheel, which is easier to use than a long row of chips.
 */
const SelectField = ({ value, onChange, options, isRTL, id }: SelectFieldProps) => (
  <select
    id={id}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    className="w-full px-4 py-3 rounded-xl border border-border bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring appearance-none"
    style={{
      backgroundImage: CHEVRON,
      backgroundRepeat: "no-repeat",
      backgroundPosition: isRTL ? "left 1rem center" : "right 1rem center",
      paddingInlineEnd: "2.5rem",
    }}
  >
    {options.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ))}
  </select>
);

export default SelectField;
