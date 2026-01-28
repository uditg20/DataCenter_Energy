'use client';

import dynamic from 'next/dynamic';
import { SolutionSummary } from '@/lib/schema';

const Plot = dynamic(() => import('react-plotly.js'), { ssr: false });

interface CostBreakdownChartProps {
  summary: SolutionSummary;
}

export default function CostBreakdownChart({ summary }: CostBreakdownChartProps) {
  const costs = [
    { name: 'Energy Cost', value: summary.energyCost, color: '#3b82f6' },
    { name: 'Peak Demand', value: summary.peakDemandCharge, color: '#ef4444' },
    { name: 'Carbon Cost', value: summary.carbonCost || 0, color: '#6b7280' },
  ];

  const revenues = [
    { name: 'DR Revenue', value: summary.drRevenue, color: '#22c55e' },
  ];

  // Waterfall chart data
  const labels = ['Energy', 'Peak Demand', 'Carbon', 'DR Revenue', 'Total'];
  const values = [
    summary.energyCost,
    summary.peakDemandCharge,
    summary.carbonCost || 0,
    -summary.drRevenue,
    summary.totalCost,
  ];

  const measure = ['relative', 'relative', 'relative', 'relative', 'total'];

  const traces: Plotly.Data[] = [
    {
      type: 'waterfall',
      orientation: 'v',
      x: labels,
      y: values,
      measure,
      text: values.map((v, i) => {
        if (i === labels.length - 1) return `$${v.toFixed(0)}`;
        return v >= 0 ? `+$${v.toFixed(0)}` : `-$${Math.abs(v).toFixed(0)}`;
      }),
      textposition: 'outside',
      connector: {
        line: { color: '#94a3b8', width: 1, dash: 'dot' },
      },
      decreasing: { marker: { color: '#22c55e' } },
      increasing: { marker: { color: '#ef4444' } },
      totals: { marker: { color: '#3b82f6' } },
    },
  ];

  const layout: Partial<Plotly.Layout> = {
    title: {
      text: 'Cost Breakdown',
      font: { size: 16 },
    },
    xaxis: {
      title: '',
    },
    yaxis: {
      title: 'Cost ($)',
      tickformat: '$,.0f',
    },
    margin: { t: 50, b: 50, l: 80, r: 40 },
    showlegend: false,
    plot_bgcolor: 'white',
    paper_bgcolor: 'white',
  };

  return (
    <div className="chart-container">
      <Plot
        data={traces}
        layout={layout}
        config={{ responsive: true, displayModeBar: false }}
        style={{ width: '100%', height: '350px' }}
      />
    </div>
  );
}
