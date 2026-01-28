'use client';

import dynamic from 'next/dynamic';
import { WorkloadSchedule } from '@/lib/schema';

const Plot = dynamic(() => import('react-plotly.js'), { ssr: false });

interface WorkloadScheduleChartProps {
  schedules: WorkloadSchedule[];
  horizon: number;
}

export default function WorkloadScheduleChart({
  schedules,
  horizon,
}: WorkloadScheduleChartProps) {
  const colors = [
    '#3b82f6', '#ef4444', '#22c55e', '#f59e0b', '#8b5cf6',
    '#06b6d4', '#ec4899', '#14b8a6', '#f97316', '#6366f1',
  ];

  const traces: Plotly.Data[] = [];

  // Create Gantt-like chart
  schedules.forEach((ws, idx) => {
    const color = colors[idx % colors.length];

    // Execution bars
    if (ws.schedule.length > 0) {
      const slots = ws.schedule.map((s) => s.slot);
      const minSlot = Math.min(...slots);
      const maxSlot = Math.max(...slots);

      traces.push({
        x: [minSlot, maxSlot + 1],
        y: [idx, idx],
        name: ws.trancheId,
        type: 'scatter',
        mode: 'lines',
        line: { color, width: 20 },
        showlegend: true,
        hovertemplate:
          `<b>${ws.trancheId}</b><br>` +
          `Slots: ${minSlot}-${maxSlot}<br>` +
          `Status: ${ws.onTime ? 'On Time' : 'Late'}<br>` +
          '<extra></extra>',
      });
    }

    // Deadline marker
    traces.push({
      x: [ws.deadline],
      y: [idx],
      name: `${ws.trancheId} Deadline`,
      type: 'scatter',
      mode: 'markers',
      marker: {
        symbol: 'line-ns',
        size: 20,
        color: ws.onTime ? '#22c55e' : '#ef4444',
        line: { width: 2 },
      },
      showlegend: false,
      hovertemplate: `Deadline: ${ws.deadline}<extra></extra>`,
    });
  });

  const layout: Partial<Plotly.Layout> = {
    title: {
      text: 'Workload Scheduling (Gantt View)',
      font: { size: 16 },
    },
    xaxis: {
      title: 'Time Slot',
      range: [-0.5, horizon + 0.5],
      showgrid: true,
      gridcolor: '#e5e7eb',
    },
    yaxis: {
      title: '',
      tickvals: schedules.map((_, idx) => idx),
      ticktext: schedules.map((ws) => ws.trancheId),
      range: [-0.5, schedules.length - 0.5],
      showgrid: false,
    },
    legend: {
      orientation: 'h',
      y: -0.2,
      x: 0.5,
      xanchor: 'center',
    },
    margin: { t: 50, b: 80, l: 100, r: 40 },
    hovermode: 'closest',
    plot_bgcolor: 'white',
    paper_bgcolor: 'white',
    shapes: [
      // Add grid lines for each workload
      ...schedules.map((_, idx) => ({
        type: 'line' as const,
        x0: 0,
        x1: horizon,
        y0: idx,
        y1: idx,
        line: { color: '#e5e7eb', width: 1 },
      })),
    ],
  };

  return (
    <div className="chart-container">
      <Plot
        data={traces}
        layout={layout}
        config={{ responsive: true, displayModeBar: false }}
        style={{ width: '100%', height: Math.max(200, schedules.length * 50 + 100) + 'px' }}
      />
      <div className="mt-4 flex items-center gap-4 text-sm text-gray-600">
        <div className="flex items-center">
          <div className="w-4 h-4 bg-green-500 rounded mr-2"></div>
          On-time completion
        </div>
        <div className="flex items-center">
          <div className="w-4 h-4 bg-red-500 rounded mr-2"></div>
          Missed deadline
        </div>
      </div>
    </div>
  );
}
