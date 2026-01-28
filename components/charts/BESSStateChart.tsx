'use client';

import dynamic from 'next/dynamic';
import { TimeSlotSolution } from '@/lib/schema';

const Plot = dynamic(() => import('react-plotly.js'), { ssr: false });

interface BESSStateChartProps {
  timeSeries: TimeSlotSolution[];
}

export default function BESSStateChart({ timeSeries }: BESSStateChartProps) {
  const hours = timeSeries.map((ts) => ts.t);

  const traces: Plotly.Data[] = [
    // SOC as area
    {
      x: hours,
      y: timeSeries.map((ts) => ts.bessSoc * 100),
      name: 'State of Charge',
      type: 'scatter',
      mode: 'lines',
      fill: 'tozeroy',
      line: { color: '#3b82f6', width: 2 },
      fillcolor: 'rgba(59, 130, 246, 0.3)',
    },
    // Charge/discharge as bars
    {
      x: hours,
      y: timeSeries.map((ts) => ts.bessCharge),
      name: 'Charging',
      type: 'bar',
      marker: { color: 'rgba(34, 197, 94, 0.7)' },
      yaxis: 'y2',
    },
    {
      x: hours,
      y: timeSeries.map((ts) => -ts.bessDischarge),
      name: 'Discharging',
      type: 'bar',
      marker: { color: 'rgba(239, 68, 68, 0.7)' },
      yaxis: 'y2',
    },
  ];

  const layout: Partial<Plotly.Layout> = {
    title: {
      text: 'Battery Energy Storage System',
      font: { size: 16 },
    },
    xaxis: {
      title: 'Hour',
      showgrid: true,
      gridcolor: '#e5e7eb',
    },
    yaxis: {
      title: 'SOC (%)',
      range: [0, 100],
      showgrid: true,
      gridcolor: '#e5e7eb',
    },
    yaxis2: {
      title: 'Power (MW)',
      overlaying: 'y',
      side: 'right',
      showgrid: false,
    },
    barmode: 'relative',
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
        style={{ width: '100%', height: '350px' }}
      />
    </div>
  );
}
