'use client';

import dynamic from 'next/dynamic';
import { TimeSlotSolution } from '@/lib/schema';

const Plot = dynamic(() => import('react-plotly.js'), { ssr: false });

interface PowerDispatchChartProps {
  timeSeries: TimeSlotSolution[];
  prices?: number[];
  showPrice?: boolean;
}

export default function PowerDispatchChart({
  timeSeries,
  prices,
  showPrice = true,
}: PowerDispatchChartProps) {
  const hours = timeSeries.map((ts) => ts.t);

  const traces: Plotly.Data[] = [
    // Stacked area for power sources
    {
      x: hours,
      y: timeSeries.map((ts) => ts.gridImport),
      name: 'Grid Import',
      type: 'scatter',
      mode: 'lines',
      fill: 'tozeroy',
      line: { color: '#ef4444', width: 0 },
      fillcolor: 'rgba(239, 68, 68, 0.6)',
      stackgroup: 'supply',
    },
    {
      x: hours,
      y: timeSeries.map((ts) => ts.solarGeneration),
      name: 'Solar',
      type: 'scatter',
      mode: 'lines',
      fill: 'tonexty',
      line: { color: '#f59e0b', width: 0 },
      fillcolor: 'rgba(245, 158, 11, 0.6)',
      stackgroup: 'supply',
    },
    {
      x: hours,
      y: timeSeries.map((ts) => ts.bessDischarge),
      name: 'BESS Discharge',
      type: 'scatter',
      mode: 'lines',
      fill: 'tonexty',
      line: { color: '#22c55e', width: 0 },
      fillcolor: 'rgba(34, 197, 94, 0.6)',
      stackgroup: 'supply',
    },
    // Load line
    {
      x: hours,
      y: timeSeries.map((ts) => ts.totalITLoad),
      name: 'Total Load',
      type: 'scatter',
      mode: 'lines',
      line: { color: '#1e40af', width: 3 },
    },
    // BESS charge (negative)
    {
      x: hours,
      y: timeSeries.map((ts) => -ts.bessCharge),
      name: 'BESS Charge',
      type: 'scatter',
      mode: 'lines',
      fill: 'tozeroy',
      line: { color: '#8b5cf6', width: 0 },
      fillcolor: 'rgba(139, 92, 246, 0.6)',
    },
  ];

  // Add price trace on secondary y-axis
  if (showPrice && prices && prices.length === timeSeries.length) {
    traces.push({
      x: hours,
      y: prices,
      name: 'Price ($/MWh)',
      type: 'scatter',
      mode: 'lines',
      line: { color: '#6b7280', width: 2, dash: 'dot' },
      yaxis: 'y2',
    });
  }

  const layout: Partial<Plotly.Layout> = {
    title: {
      text: 'Power Dispatch & Load Profile',
      font: { size: 16 },
    },
    xaxis: {
      title: 'Hour',
      showgrid: true,
      gridcolor: '#e5e7eb',
    },
    yaxis: {
      title: 'Power (MW)',
      showgrid: true,
      gridcolor: '#e5e7eb',
    },
    yaxis2: showPrice ? {
      title: 'Price ($/MWh)',
      overlaying: 'y',
      side: 'right',
      showgrid: false,
    } : undefined,
    legend: {
      orientation: 'h',
      y: -0.15,
      x: 0.5,
      xanchor: 'center',
    },
    margin: { t: 50, b: 80, l: 60, r: 60 },
    hovermode: 'x unified',
    plot_bgcolor: 'white',
    paper_bgcolor: 'white',
  };

  return (
    <div className="chart-container">
      <Plot
        data={traces}
        layout={layout}
        config={{ responsive: true, displayModeBar: false }}
        style={{ width: '100%', height: '400px' }}
      />
    </div>
  );
}
