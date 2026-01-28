interface MetricCardProps {
  label: string;
  value: string | number;
  unit?: string;
  change?: number;
  changeLabel?: string;
  icon?: React.ReactNode;
  className?: string;
}

export default function MetricCard({
  label,
  value,
  unit,
  change,
  changeLabel,
  icon,
  className = '',
}: MetricCardProps) {
  const isPositiveChange = change !== undefined && change >= 0;

  return (
    <div className={`metric-card ${className}`}>
      <div className="flex items-center justify-between">
        <span className="metric-label">{label}</span>
        {icon && <span className="text-gray-400">{icon}</span>}
      </div>
      <div className="mt-2">
        <span className="metric-value">
          {typeof value === 'number' ? value.toLocaleString() : value}
        </span>
        {unit && <span className="text-sm text-gray-500 ml-1">{unit}</span>}
      </div>
      {change !== undefined && (
        <div className={`metric-change ${isPositiveChange ? 'metric-change-positive' : 'metric-change-negative'}`}>
          {isPositiveChange ? '↑' : '↓'} {Math.abs(change).toFixed(1)}%
          {changeLabel && <span className="text-gray-500 ml-1">{changeLabel}</span>}
        </div>
      )}
    </div>
  );
}
