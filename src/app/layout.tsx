import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "專案工作時程與總覽控管系統",
  description: "多人即時共編的專案工作時程、總覽與甘特圖控管系統",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <head>
        <title>專案工作時程與總覽控管系統</title>
        <meta property="og:title" content="專案工作時程與總覽控管系統" />
        <meta property="og:image" content="/og.jpg" />
        <meta property="og:image:type" content="image/jpeg" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
      </head>
      <body>{children}</body>
    </html>
  );
}
