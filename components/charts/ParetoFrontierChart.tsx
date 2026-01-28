'use client';

import dynamic from 'next/dynamic';
import { ParetoPoint } from '@/lib/schema';

const Plot = dynamic(() => import('react-plotly.js'), { ssr: false });

interface ParetoFrontierChartProps {
  points: ParetoPoint[];
  selectedPoint?: number;
  onPointSelect?: (pointId: number) => void;
}

export default function ParetoFrontierChart({
  points,
  selectedPoint,
  onPointSelect,
}: ParetoFrontierChartProps) {
  // Sort points by cost
  const sortedPoints = [...points].sort((a, b) => a.cost - b.cost);

  const costs = sortedPoints.map((p) => p.cost);
  const reliability = sortedPoints.map((p) => p.reliability * 100);
  const pointIds = sortedPoints.map((p) => p.id);

  // Find knee point (maximum distance from line connecting extremes)
  let kneeIndex = 0;
  if (sortedPoints.length >= 3) {
    const x1 = costs[0];
    const y1 = reliability[0];
    const x2 = costs[costs.length - 1];
    const y2 = reliability[reliability.length - 1];

    let maxDist = 0;
    for (let i = 1; i < sortedPoints.length - 1; i++) {
      const a = y2 - y1;
      const b = x1 - x2;
      const c = x2 * y1 - x1 * y2;
      const dist = Math.abs(a * costs[i] + b * reliability[i] + c) / Math.sqrt(a * a + b * b);
      if (dist > maxDist) {
        maxDist = dist;
        kneeIndex = i;
      }
    }
  }

  const traces: Plotly.Data[] = [
    // Frontier line
    {
      x: costs,
      y: reliability,
      name: 'Pareto Frontier',
      type: 'scatter',
      mode: 'lines+markers',
      line: { color: '#3b82f6', width: 2 },
      marker: {
        size: 10,
        color: pointIds.map((id, idx) => {
          if (id === selectedPoint) return '#ef4444';
          if (idx === kneeIndex) return '#22c55e';
          return '#3b82f6';
        }),
        line: { color: 'white', width: 2 },
      },
      text: pointIds.map((id, idx) => {
        let label = `Point ${id + 1}`;
        if (idx === kneeIndex) label += ' (Recommended)';
        if (id === selectedPoint) label += ' (Selected)';
        return label;
      }),
      hovertemplate:
        '<b>%{text}</b><br>' +
        'Cost: $%{x:,.0f}<br>' +
        'Availability: %{y:.2f}%<br>' +
        '<extra></extra>',
      customdata: pointIds,
    },
    // Highlight knee point
    {
      x: [costs[kneeIndex]],
      y: [reliability[kneeIndex]],
      name: 'Recommended (Knee)',
      type: 'scatter',
      mode: 'markers',
      marker: {
        size: 16,
        color: 'rgba(34, 197, 94, 0.3)',
        line: { color: '#22c55e', width: 2 },
      },
      showlegend: true,
    },
  ];

  // Add selected point highlight
  if (selectedPoint !== undefined) {
    const selectedIdx = sortedPoints.findIndex((p) => p.id === selectedPoint);
    if (selectedIdx >= 0) {
      traces.push({
        x: [costs[selectedIdx]],
        y: [reliability[selectedIdx]],
        name: 'Selected',
        type: 'scatter',
        mode: 'markers',
        marker: {
          size: 18,
          color: 'rgba(239, 68, 68, 0.3)',
          line: { color: '#ef4444', width: 2 },
        },
        showlegend: true,
      });
    }
  }

  const layout: Partial<Plotly.Layout> = {
    title: {
      text: 'Reliability-Cost Pareto Frontier',
      font: { size: 16 },
    },
    xaxis: {
      title: 'Total Cost ($)',
      showgrid: true,
      gridcolor: '#e5e7eb',
      tickformat: '$,.0f',
    },
    yaxis: {
      title: 'Availability (%)',
      showgrid: true,
      gridcolor: '#e5e7eb',
      range: [Math.min(...reliability) - 0.5, 100.1],
    },
    legend: {
      orientation: 'h',
      y: -0.15,
      x: 0.5,
      xanchor: 'center',
    },
    margin: { t: 50, b: 80, l: 80, r: 40 },
    hovermode: 'closest',
    plot_bgcolor: 'white',
    paper_bgcolor: 'white',
    annotations: [
      {
        x: costs[0],
        y: reliability[0],
        text: 'Low Cost',
        showarrow: true,
        arrowhead: 2,
        ax: -40,
        ay: 30,
        font: { size: 11, color: '#6b7280' },
      },
      {
        x: costs[costs.length - 1],
        y: reliability[reliability.length - 1],
        text: 'High Reliability',
        showarrow: true,
        arrowhead: 2,
        ax: 40,
        ay: -30,
        font: { size: 11, color: '#6b7280' },
      },
    ],
  };

  return (
    <div className="chart-container">
      <Plot
        data={traces}
        layout={layout}
        config={{ responsive: true, displayModeBar: false }}
        style={{ width: '100%', height: '400px' }}
        onClick={(data) => {
          if (data.points[0]?.customdata && onPointSelect) {
            onPointSelect(data.points[0].customdata as number);
          }
        }}
      />
      <div className="mt-4 text-sm text-gray-600">
        <p>
          <span className="inline-block w-3 h-3 rounded-full bg-green-500 mr-2"></span>
          <strong>Recommended:</strong> Knee point offers best trade-off between cost and reliability
        </p>
        <p className="mt-1">
          Click on any point to view detailed solution
        </p>
      </div>
    </div>
  );
}
