import type { Metadata } from "next";
import { Noto_Sans_JP } from "next/font/google";
import "./globals.css";

const notoSansJp = Noto_Sans_JP({
  variable: "--font-noto-sans-jp",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
});

export const metadata: Metadata = {
  title: {
    default: "Pilgrimage Passport",
    template: "%s | Pilgrimage Passport",
  },
  description: "御朱印とともに、参拝の軌跡を記録する。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // 翻訳拡張機能などが <html> にクラスを足しても警告を出さない（この要素の属性だけが対象）
    <html
      lang="ja"
      className={`${notoSansJp.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
