"use client";

import React, { useEffect, useRef, useState } from "react";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import {
  AlertTriangle,
  Camera,
  Check,
  HelpCircle,
  X,
} from "lucide-react";

export function cn(...inputs: (string | undefined | null | false)[]) {
  return twMerge(clsx(inputs));
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "outline" | "outline-primary" | "ghost" | "danger";
  size?: "sm" | "md";
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-[6px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5045] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer";
  const variants = {
    primary: "bg-[#0D5045] text-white hover:bg-[#0A4037] border border-[#0D5045]",
    outline:
      "bg-white text-[#20272B] border border-[#D8DEDF] hover:bg-[#F5F7F7]",
    "outline-primary":
      "bg-white text-[#0D5045] border border-[#0D5045] hover:bg-[#F2F8F6]",
    ghost: "bg-transparent text-[#20272B] hover:bg-[#F5F7F7] border border-transparent",
    danger: "bg-[#B33D3D] text-white hover:bg-[#963232] border border-[#B33D3D]",
  };
  const sizes = {
    sm: "h-8 px-3 text-xs",
    md: "h-10 px-4 text-sm",
  };
  return (
    <button
      className={cn(base, variants[variant], sizes[size], className)}
      {...props}
    >
      {children}
    </button>
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-[6px] border border-[#B8C2C5] bg-white px-3 text-sm text-[#20272B] placeholder:text-[#8B969B] focus:border-[#0D5045] focus:outline-none focus:ring-1 focus:ring-[#0D5045] disabled:bg-[#F5F7F7] disabled:text-[#68747A]",
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-10 w-full rounded-[6px] border border-[#B8C2C5] bg-white px-3 text-sm text-[#20272B] focus:border-[#0D5045] focus:outline-none focus:ring-1 focus:ring-[#0D5045] disabled:bg-[#F5F7F7]",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function FieldLabel({
  htmlFor,
  className,
  children,
}: {
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn("mb-1.5 block text-[13px] font-medium text-[#20272B]", className)}
    >
      {children}
    </label>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h1 className="font-heading text-[24px] font-bold tracking-tight text-[#20272B] leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-[13px] text-[#68747A]">{subtitle}</p>
        )}
      </div>
      {actions && (
        <div className="no-print flex flex-wrap items-center gap-2.5">{actions}</div>
      )}
    </div>
  );
}

export function TableCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-[8px] border border-[#D8DEDF] bg-white",
        className
      )}
    >
      <div className="overflow-x-auto">{children}</div>
    </div>
  );
}

export function StatusBadge({
  tone,
  children,
}: {
  tone: "success" | "warning" | "danger" | "muted";
  children: React.ReactNode;
}) {
  const dotColors = {
    success: "bg-[#25804C]",
    warning: "bg-[#A66B12]",
    danger: "bg-[#B33D3D]",
    muted: "bg-[#68747A]",
  };
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#20272B]">
      <span className={cn("h-2 w-2 rounded-[2px]", dotColors[tone])} />
      <span>{children}</span>
    </span>
  );
}

export function Banner({
  tone,
  children,
  className,
}: {
  tone: "success" | "warning" | "danger" | "accent-danger" | "accent-warning" | "accent-dark";
  children: React.ReactNode;
  className?: string;
}) {
  const styles = {
    success: "border border-[#C9E2D5] bg-[#E3F1EA] text-[#0D5045] font-medium",
    warning: "border border-[#F1DDA3] bg-[#FDF3D7] text-[#7A4E0B] font-medium",
    danger: "border border-[#F1C9C7] bg-[#FBE9E8] text-[#B33D3D] font-medium",
    "accent-danger":
      "border border-[#D8DEDF] border-l-4 border-l-[#B33D3D] bg-white text-[#20272B] font-medium",
    "accent-warning":
      "border border-[#D8DEDF] border-l-4 border-l-[#A66B12] bg-white text-[#20272B] font-medium",
    "accent-dark":
      "border border-[#D8DEDF] border-l-4 border-l-[#20272B] bg-white text-[#20272B] font-medium",
  };
  return (
    <div className={cn("rounded-[6px] px-4 py-3 text-[13px]", styles[tone], className)}>
      {children}
    </div>
  );
}

export function SkeletonRows({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-10 w-full animate-pulse rounded-[6px] bg-[#ECEFEF]"
        />
      ))}
    </div>
  );
}

export type StateCardVariant =
  | "success"
  | "confirm"
  | "warning"
  | "danger"
  | "not-found"
  | "empty";

export function StateCard({
  variant,
  title,
  description,
  actions,
}: {
  variant: StateCardVariant;
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  const iconBadge = () => {
    switch (variant) {
      case "success":
        return (
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-[#1E7E48] text-white">
            <Check className="h-5 w-5 stroke-[2.5]" />
          </div>
        );
      case "warning":
        return (
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-[#A66B12] text-white font-bold text-lg">
            !
          </div>
        );
      case "danger":
        return (
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-[#B33D3D] text-white font-bold text-lg">
            !
          </div>
        );
      case "empty":
        return (
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-[#68747A] text-white font-bold text-base">
            0
          </div>
        );
      case "confirm":
      case "not-found":
      default:
        return (
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-[#68747A] text-white font-bold text-lg">
            <HelpCircle className="h-5 w-5" />
          </div>
        );
    }
  };

  return (
    <div className="mx-auto mt-10 max-w-[440px] rounded-[8px] border border-[#D8DEDF] bg-white px-8 py-9 text-center">
      {iconBadge()}
      <h2 className="font-heading text-[20px] font-bold text-[#20272B]">{title}</h2>
      <p className="mt-2 text-[13px] text-[#68747A] leading-relaxed">{description}</p>
      {actions && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          {actions}
        </div>
      )}
    </div>
  );
}

export function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
  title = "Scan barcode",
}: {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
  title?: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [cameraError, setCameraError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let cancelled = false;

    async function startCamera() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError("Camera access is not available in this browser. Enter barcode manually below.");
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        // Native BarcodeDetector if available
        const Detector = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (el: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
        if (Detector && videoRef.current) {
          const detector = new Detector({
            formats: ["ean_13", "ean_8", "code_128", "code_39", "qr_code"],
          });
          timer = setInterval(async () => {
            if (!videoRef.current || cancelled) return;
            try {
              const results = await detector.detect(videoRef.current);
              if (results.length > 0 && results[0].rawValue) {
                onDetected(results[0].rawValue);
                onClose();
              }
            } catch {
              // ignore frame read error
            }
          }, 400);
        } else {
          setCameraError("Live barcode decoding is unavailable here. Use manual entry below.");
        }
      } catch {
        setCameraError("Could not start device camera. Enter barcode or transfer number manually below.");
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [open, onClose, onDetected]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-[8px] border border-[#D8DEDF] bg-white p-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-[#0D5045]" />
            <h3 className="font-heading text-lg font-bold text-[#20272B]">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#68747A] hover:text-[#20272B]"
            aria-label="Close scanner"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 overflow-hidden rounded-[6px] border border-[#D8DEDF] bg-[#F5F7F7]">
          <video ref={videoRef} className="h-44 w-full object-cover" muted playsInline />
        </div>

        {cameraError && (
          <div className="mb-4 flex items-start gap-2 rounded-[6px] border border-[#F1DDA3] bg-[#FDF3D7] p-3 text-xs text-[#7A4E0B]">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{cameraError}</span>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manualCode.trim()) {
              onDetected(manualCode.trim());
              setManualCode("");
              onClose();
            }
          }}
          className="flex gap-2"
        >
          <Input
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Enter or paste barcode / code"
            autoFocus
          />
          <Button type="submit">Apply</Button>
        </form>
      </div>
    </div>
  );
}
