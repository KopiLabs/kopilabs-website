import type { ReactNode } from "react";
import { Geist } from "next/font/google";
import "./public.css";

const geist = Geist({ subsets: ["latin"], display: "swap" });

export const metadata = { title: "Kopi Labs", description: "Clients book themselves. You focus on the work.", icons: { icon: "/favicon.svg" } };

// The pages customers see: a business's booking link and the tutor list.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className={geist.className}>{children}</body>
    </html>
  );
}
