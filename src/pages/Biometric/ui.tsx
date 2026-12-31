export const Button = ({
  variant = "secondary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" }) => (
  <button
    type="button"
    {...props}
    className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
      {
        primary: "bg-lantern-blue-600 text-white hover:opacity-90",
        secondary:
          "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200",
        danger: "border border-red-300 bg-white text-red-700 hover:bg-red-50 dark:bg-gray-800 dark:text-red-400",
      }[variant]
    } ${className}`}
  />
);
