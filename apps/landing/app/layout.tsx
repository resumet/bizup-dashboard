import type { ReactNode } from "react";
import { ToastProvider } from "@/components/ui/toast";
import "./styles.css";

export const metadata = { title: "비즈업클래스" };
export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="ko"><body><ToastProvider>{children}</ToastProvider></body></html>;
}
