import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Data Center Energy Optimizer',
  description: 'Data Center + BESS + Grid-Interactive Compute Sizing & Dispatch Optimizer with Reliability-Cost Pareto Frontier',
  keywords: ['data center', 'energy optimization', 'BESS', 'demand response', 'MILP', 'Pareto'],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-gray-50">{children}</body>
    </html>
  );
}
