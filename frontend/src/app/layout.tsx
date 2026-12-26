import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'RetentionIQ — Enterprise AI Customer Retention & Intelligence Platform',
  description:
    'Multi-industry customer churn prediction, explainable risk intelligence, CLV forecasting, and LangGraph agentic retention automation.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased selection:bg-indigo-500/20 selection:text-indigo-700 dark:selection:text-indigo-300">
        {children}
      </body>
    </html>
  );
}
