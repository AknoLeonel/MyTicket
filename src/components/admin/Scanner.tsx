"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useReducedMotionSafe } from "@/components/ui/useReducedMotionSafe";
import { use, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { browser } from "react-dom";
import { cn } from "@/components/ui/primitives";
import { LogoutButton } from "./LogoutButton";
import { formatTime } from "@/lib/format";
import type { CheckInResult } from "@/lib/types";

/**
 * Leitor de QR da portaria — tela cheia, otimizado para velocidade.
 *
 * Pipeline: getUserMedia (câmera traseira) → a cada ~110ms (≈9 fps) decodifica
 * um frame com BarcodeDetector nativo (Android/Chrome) ou, se indisponível,
 * jsQR num canvas reduzido (recorte central 480×480) → POST /api/admin/checkin.
 * O mesmo QR é ignorado por 3s para não validar duas vezes seguidas.
 */

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

type ApiResult =
  | CheckInResult
  | { status: "network_error" }
  | { status: "server_error" }
  | { status: "unauthorized" };

type Tone = "ok" | "error" | "warn";

type Phase = "idle" | "starting" | "scanning" | "denied" | "insecure" | "nocamera" | "error";

type RecentScan = { id: number; at: number; tone: Tone; title: string; detail: string };

type DetectedBarcode = { rawValue: string };
type BarcodeDetectorLike = { detect(source: CanvasImageSource): Promise<DetectedBarcode[]> };
type BarcodeDetectorCtor = {
  new (opts: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
};
type JsQrFn = (typeof import("jsqr"))["default"];
type WakeLockSentinelLike = { release(): Promise<void>; released?: boolean };

const DECODE_INTERVAL_MS = 110;
const SAME_PAYLOAD_DEBOUNCE_MS = 3000;
/** QR que acabou de ser liberado nesta sessão é ignorado por este tempo (convidado ainda segurando o celular). */
const ADMITTED_IGNORE_MS = 60_000;
const OK_DISMISS_MS = 2500;
const ERROR_DISMISS_MS = 3500;
const JSQR_SIZE = 480;
const COUNT_KEY = "mt_scanner_count";
const RECENT_KEY = "mt_scanner_recent";
const SOUND_KEY = "mt_scanner_sound";

// ---------------------------------------------------------------------------
// Apresentação do resultado
// ---------------------------------------------------------------------------

type View = { tone: Tone; title: string; name?: string; lines: string[] };

function minutesAgo(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 1) return "agora há pouco";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  return `há ${h}h${String(min % 60).padStart(2, "0")}`;
}

function describe(r: ApiResult): View {
  switch (r.status) {
    case "ok":
      return {
        tone: "ok",
        title: "Liberado",
        name: r.ticket.holderName,
        lines: [r.ticket.lotName, `Ingresso ${r.ticket.code}`, `Pedido ${r.order.code}`],
      };
    case "already_used":
      return {
        tone: "error",
        title: "Já utilizado",
        name: r.ticket.holderName,
        lines: [
          r.ticket.checkedInAt
            ? `Entrou às ${formatTime(r.ticket.checkedInAt)} (${minutesAgo(r.ticket.checkedInAt)})`
            : "Entrada já registrada",
          r.ticket.checkedInBy ? `Validado por ${r.ticket.checkedInBy}` : "",
          `Ingresso ${r.ticket.code}`,
        ].filter(Boolean),
      };
    case "invalid_signature":
      return { tone: "error", title: "Inválido", lines: ["QR Code não reconhecido ou adulterado.", "Não libere a entrada."] };
    case "not_found":
      return { tone: "error", title: "Não encontrado", lines: ["Nenhum ingresso com esse código.", "Confira e tente de novo."] };
    case "not_paid":
      return {
        tone: "warn",
        title: "Pagamento não confirmado",
        name: r.ticket.holderName,
        lines: ["O PIX deste pedido não foi confirmado.", `Ingresso ${r.ticket.code}`],
      };
    case "cancelled":
      return {
        tone: "warn",
        title: "Cancelado",
        name: r.ticket.holderName,
        lines: ["Este ingresso foi cancelado.", `Ingresso ${r.ticket.code}`],
      };
    case "unauthorized":
      return { tone: "warn", title: "Sessão expirada", lines: ["Entre novamente no painel para continuar."] };
    case "server_error":
      return { tone: "warn", title: "Erro no servidor", lines: ["Não foi possível validar agora.", "Tente novamente."] };
    case "network_error":
    default:
      return { tone: "warn", title: "Sem conexão", lines: ["Não foi possível validar.", "Verifique a internet e tente de novo."] };
  }
}

const TONE_BG: Record<Tone, string> = {
  ok: "bg-success",
  error: "bg-danger",
  warn: "bg-warning",
};

// ---------------------------------------------------------------------------
// Feedback (som + vibração)
// ---------------------------------------------------------------------------

function playTones(ctx: AudioContext, tone: Tone) {
  if (ctx.state === "suspended") void ctx.resume();
  const seq: [freq: number, start: number, dur: number][] =
    tone === "ok"
      ? [
          [880, 0, 0.09],
          [1320, 0.1, 0.14],
        ]
      : tone === "warn"
        ? [
            [520, 0, 0.16],
            [520, 0.22, 0.16],
          ]
        : [
            [196, 0, 0.18],
            [147, 0.2, 0.32],
          ];
  const t0 = ctx.currentTime + 0.01;
  for (const [freq, start, dur] of seq) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = tone === "error" ? "square" : "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t0 + start);
    gain.gain.exponentialRampToValueAtTime(tone === "error" ? 0.18 : 0.3, t0 + start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + start + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0 + start);
    osc.stop(t0 + start + dur + 0.03);
  }
}

function vibrate(tone: Tone) {
  try {
    navigator.vibrate?.(tone === "ok" ? 90 : tone === "warn" ? [120, 80, 120] : [250, 100, 250, 100, 250]);
  } catch {
    /* iOS não suporta */
  }
}

function readSession<T>(key: string, fallback: T): T {
  try {
    const v = sessionStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeSession(key: string, value: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// Componente
// ---------------------------------------------------------------------------

export function Scanner({ operator, canOpenPanel = true }: { operator: string; canOpenPanel?: boolean }) {
  // Só renderiza no navegador (câmera, sessionStorage); no servidor fica o fallback do <Suspense>.
  use(browser("O leitor usa câmera e armazenamento local do navegador."));
  const reduceMotion = useReducedMotionSafe();

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const detectorRef = useRef<BarcodeDetectorLike | null>(null);
  const jsqrRef = useRef<JsQrFn | null>(null);
  const decodingRef = useRef(false);
  const pausedRef = useRef(false);
  const lastDecodeRef = useRef(0);
  const lastPayloadRef = useRef<{ payload: string; at: number } | null>(null);
  /** payload → quando foi liberado ("ok") neste aparelho. Evita "JÁ UTILIZADO" logo após entrar. */
  const admittedRef = useRef<Map<string, number>>(new Map());
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const facingRef = useRef<"environment" | "user">("environment");

  const [phase, setPhase] = useState<Phase>("idle");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ view: View; duration: number | null; key: number } | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraCount, setCameraCount] = useState(0);
  // Estado persistido por aba (sobrevive a um recarregar acidental).
  const [count, setCount] = useState(() => readSession(COUNT_KEY, 0));
  const [recent, setRecent] = useState<RecentScan[]>(() => readSession<RecentScan[]>(RECENT_KEY, []));
  const [sheet, setSheet] = useState<"none" | "manual" | "recent">("none");
  const [manualCode, setManualCode] = useState("");
  const [sound, setSound] = useState(() => {
    try {
      return localStorage.getItem(SOUND_KEY) !== "off";
    } catch {
      return true;
    }
  });
  const soundRef = useRef(sound);
  const recentIdRef = useRef(recent.reduce((m, x) => Math.max(m, x.id), 0));
  const [engine, setEngine] = useState<"native" | "jsqr" | null>(null);

  // Pausa a leitura enquanto há overlay, folha aberta ou requisição em andamento.
  useEffect(() => {
    pausedRef.current = pending || result !== null || sheet !== "none";
  }, [pending, result, sheet]);

  // ---- Wake Lock ---------------------------------------------------------
  const requestWakeLock = useCallback(async () => {
    const wl = (navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> } })
      .wakeLock;
    if (!wl || (wakeLockRef.current && !wakeLockRef.current.released)) return;
    try {
      wakeLockRef.current = await wl.request("screen");
    } catch {
      /* bateria fraca / não permitido — segue sem */
    }
  }, []);

  // ---- Câmera ------------------------------------------------------------
  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setTorchOn(false);
  }, []);

  const decodeFrame = useCallback(async (video: HTMLVideoElement): Promise<string | null> => {
    if (detectorRef.current) {
      try {
        const codes = await detectorRef.current.detect(video);
        return codes[0]?.rawValue ?? null;
      } catch {
        // Alguns aparelhos expõem a API mas falham em runtime → cai para jsQR.
        detectorRef.current = null;
        setEngine("jsqr");
      }
    }
    if (!jsqrRef.current) {
      jsqrRef.current = (await import("jsqr")).default;
    }
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;
    const canvas = (canvasRef.current ??= document.createElement("canvas"));
    if (canvas.width !== JSQR_SIZE) {
      canvas.width = JSQR_SIZE;
      canvas.height = JSQR_SIZE;
    }
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    // Recorte quadrado central (onde fica a mira), reduzido para 480px: rápido e suficiente.
    const side = Math.min(vw, vh);
    ctx.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, JSQR_SIZE, JSQR_SIZE);
    const img = ctx.getImageData(0, 0, JSQR_SIZE, JSQR_SIZE);
    return jsqrRef.current(img.data, JSQR_SIZE, JSQR_SIZE, { inversionAttempts: "dontInvert" })?.data ?? null;
  }, []);

  // Referência estável para o handler de detecção (evita recriar o loop).
  const onDetectedRef = useRef<(raw: string) => void>(() => {});

  const loop = useCallback(() => {
    const tick = (now: number) => {
      rafRef.current = requestAnimationFrame(tick);
      if (pausedRef.current || decodingRef.current) return;
      if (now - lastDecodeRef.current < DECODE_INTERVAL_MS) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      lastDecodeRef.current = now;
      decodingRef.current = true;
      decodeFrame(video)
        .then((raw) => {
          if (raw && !pausedRef.current) onDetectedRef.current(raw);
        })
        .catch(() => {})
        .finally(() => {
          decodingRef.current = false;
        });
    };
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
  }, [decodeFrame]);

  const startCamera = useCallback(
    async (facing: "environment" | "user" = facingRef.current) => {
      stopCamera();
      facingRef.current = facing;
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setPhase("insecure");
        return;
      }
      setPhase("starting");

      // Motor de leitura: nativo quando suporta QR, senão jsQR (carregado sob demanda).
      if (!detectorRef.current && engine !== "jsqr") {
        const BD = (globalThis as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
        try {
          const formats = BD ? ((await BD.getSupportedFormats?.()) ?? ["qr_code"]) : [];
          if (BD && formats.includes("qr_code")) {
            detectorRef.current = new BD({ formats: ["qr_code"] });
            setEngine("native");
          }
        } catch {
          detectorRef.current = null;
        }
        if (!detectorRef.current) {
          setEngine("jsqr");
          void import("jsqr").then((m) => (jsqrRef.current = m.default));
        }
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => {});

        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
        setTorchSupported(Boolean(caps?.torch));

        navigator.mediaDevices
          .enumerateDevices()
          .then((d) => setCameraCount(d.filter((x) => x.kind === "videoinput").length))
          .catch(() => {});

        setPhase("scanning");
        void requestWakeLock();
        loop();
      } catch (err) {
        const name = err instanceof DOMException ? err.name : "";
        if (name === "NotAllowedError" || name === "SecurityError") setPhase("denied");
        else if (name === "NotFoundError" || name === "OverconstrainedError") setPhase("nocamera");
        else setPhase("error");
      }
    },
    [engine, loop, requestWakeLock, stopCamera],
  );

  // ---- Validação -----------------------------------------------------------
  const dismiss = useCallback(() => {
    if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    dismissTimerRef.current = null;
    setResult(null);
    // Reinicia a janela de debounce a partir do fechamento: o mesmo QR ainda
    // na frente da câmera não dispara de novo imediatamente.
    if (lastPayloadRef.current) lastPayloadRef.current.at = Date.now();
  }, []);

  const showResult = useCallback(
    (r: ApiResult) => {
      const view = describe(r);
      if (soundRef.current && audioRef.current) {
        try {
          playTones(audioRef.current, view.tone);
        } catch {
          /* ignore */
        }
      }
      vibrate(view.tone);

      if (r.status === "ok") {
        setCount((c) => {
          writeSession(COUNT_KEY, c + 1);
          return c + 1;
        });
      }
      const entry: RecentScan = {
        id: ++recentIdRef.current,
        at: Date.now(),
        tone: view.tone,
        title: view.title,
        detail: [view.name, "ticket" in r ? r.ticket.code : null].filter(Boolean).join(" · "),
      };
      setRecent((list) => {
        const next = [entry, ...list].slice(0, 15);
        writeSession(RECENT_KEY, next);
        return next;
      });

      const duration = r.status === "unauthorized" ? null : view.tone === "ok" ? OK_DISMISS_MS : ERROR_DISMISS_MS;
      setResult({ view, duration, key: entry.id });
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
      if (duration) dismissTimerRef.current = setTimeout(dismiss, duration);
    },
    [dismiss],
  );

  const submit = useCallback(
    async (body: { payload: string } | { code: string }) => {
      pausedRef.current = true;
      setPending(true);
      let r: ApiResult;
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        const res = await fetch("/api/admin/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          cache: "no-store",
          signal: controller.signal,
        });
        clearTimeout(timeout);
        if (res.status === 401) r = { status: "unauthorized" };
        else if (!res.ok) r = { status: "server_error" };
        else r = (await res.json()) as CheckInResult;
      } catch {
        r = { status: "network_error" };
      }
      setPending(false);
      if (r.status === "ok" && "payload" in body) {
        const map = admittedRef.current;
        map.set(body.payload, Date.now());
        if (map.size > 500) map.delete(map.keys().next().value!);
      }
      showResult(r);
    },
    [showResult],
  );

  useEffect(() => {
    onDetectedRef.current = (raw: string) => {
      const now = Date.now();
      const admittedAt = admittedRef.current.get(raw);
      if (admittedAt !== undefined && now - admittedAt < ADMITTED_IGNORE_MS) return; // acabou de entrar
      const last = lastPayloadRef.current;
      if (last && last.payload === raw && now - last.at < SAME_PAYLOAD_DEBOUNCE_MS) return;
      lastPayloadRef.current = { payload: raw, at: now };
      void submit({ payload: raw });
    };
  }, [submit]);

  // ---- Ações da UI ---------------------------------------------------------
  const unlockAudio = useCallback(() => {
    if (audioRef.current) {
      if (audioRef.current.state === "suspended") void audioRef.current.resume();
      return;
    }
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) audioRef.current = new Ctor();
  }, []);

  const onStart = () => {
    unlockAudio(); // precisa de gesto do usuário (iOS)
    void startCamera();
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as unknown as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const switchCamera = () => {
    void startCamera(facingRef.current === "environment" ? "user" : "environment");
  };

  const toggleSound = () => {
    unlockAudio();
    const next = !sound;
    setSound(next);
    soundRef.current = next;
    try {
      localStorage.setItem(SOUND_KEY, next ? "on" : "off");
    } catch {
      /* ignore */
    }
  };

  const onManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    unlockAudio();
    setSheet("none");
    setManualCode("");
    void submit({ code });
  };

  // ---- Ciclo de vida -------------------------------------------------------
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      const track = streamRef.current?.getVideoTracks()[0];
      if (!streamRef.current) return;
      if (!track || track.readyState === "ended") {
        void startCamera();
      } else {
        void videoRef.current?.play().catch(() => {});
        void requestWakeLock();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [startCamera, requestWakeLock]);

  useEffect(() => {
    return () => {
      stopCamera();
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
      void wakeLockRef.current?.release().catch(() => {});
      void audioRef.current?.close().catch(() => {});
    };
  }, [stopCamera]);

  // Esc fecha overlay/folhas (teclado em desktop / leitor externo).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (result) dismiss();
      else setSheet("none");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [result, dismiss]);

  // ---- Render --------------------------------------------------------------
  const scanning = phase === "scanning";

  return (
    <div className="fixed inset-0 z-50 flex touch-manipulation flex-col overflow-hidden overscroll-none bg-black text-cream select-none">
      {/* Vídeo da câmera */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        aria-hidden
        className={cn("absolute inset-0 size-full object-cover", !scanning && "opacity-0")}
      />

      {/* Barra superior */}
      <header className="relative z-10 flex items-center justify-between gap-2 bg-gradient-to-b from-black/80 to-transparent px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-6">
        {canOpenPanel ? (
          <Link
            href="/admin"
            className="inline-flex h-12 items-center gap-1 rounded-full bg-white/10 px-4 text-sm font-bold backdrop-blur"
            aria-label="Voltar ao painel"
          >
            <span aria-hidden>←</span> Painel
          </Link>
        ) : (
          // Login da portaria: sem acesso ao painel, só sair.
          <LogoutButton className="h-12 bg-white/10 text-cream backdrop-blur" />
        )}
        <div className="min-w-0 text-center">
          <p className="font-display text-xs font-bold uppercase tracking-widest text-pink">Portaria</p>
          <p className="truncate text-sm font-semibold">{operator}</p>
        </div>
        <div
          className="inline-flex h-12 min-w-12 items-center justify-center gap-1.5 rounded-full bg-success px-4 font-display text-base font-black text-night tabular-nums"
          aria-label={`${count} entradas liberadas nesta sessão`}
          title="Entradas liberadas neste aparelho"
        >
          <span aria-hidden>✓</span>
          {count}
        </div>
      </header>

      {/* Área central */}
      <div className="relative z-0 flex flex-1 flex-col items-center justify-center px-6">
        {scanning && <Viewfinder pending={pending} reduceMotion={Boolean(reduceMotion)} />}
        {phase === "idle" && <IdleCard onStart={onStart} onManual={() => setSheet("manual")} />}
        {phase === "starting" && (
          <div className="flex flex-col items-center gap-4 text-lilac" role="status">
            <span className="size-12 animate-spin rounded-full border-4 border-white/20 border-t-pink" />
            Abrindo a câmera…
          </div>
        )}
        {(phase === "denied" || phase === "insecure" || phase === "nocamera" || phase === "error") && (
          <CameraProblem phase={phase} onRetry={onStart} onManual={() => setSheet("manual")} />
        )}
      </div>

      {/* Barra inferior */}
      <nav
        aria-label="Controles do leitor"
        className="relative z-10 bg-gradient-to-t from-black/90 to-transparent px-3 pt-8 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <div className="mx-auto flex max-w-md items-stretch justify-center gap-2">
          <ControlButton label="Digitar código" onClick={() => setSheet("manual")} primary>
            <KeyIcon />
          </ControlButton>
          {scanning && torchSupported && (
            <ControlButton label={torchOn ? "Desligar lanterna" : "Lanterna"} onClick={toggleTorch} active={torchOn}>
              <TorchIcon />
            </ControlButton>
          )}
          {scanning && cameraCount > 1 && (
            <ControlButton label="Trocar câmera" onClick={switchCamera}>
              <SwitchIcon />
            </ControlButton>
          )}
          <ControlButton label="Últimas leituras" onClick={() => setSheet("recent")} badge={recent.length || undefined}>
            <ListIcon />
          </ControlButton>
          <ControlButton label={sound ? "Som ligado" : "Som desligado"} onClick={toggleSound} active={!sound}>
            {sound ? <SoundIcon /> : <MuteIcon />}
          </ControlButton>
        </div>
        {engine && scanning && (
          <p className="mt-2 text-center text-[10px] uppercase tracking-widest text-white/40">
            {engine === "native" ? "Leitura nativa" : "Leitura compatível"}
          </p>
        )}
      </nav>

      {/* Folha: digitar código */}
      <BottomSheet open={sheet === "manual"} onClose={() => setSheet("none")} title="Digitar código do ingresso">
        <form onSubmit={onManualSubmit} className="space-y-4">
          <label htmlFor="manual-code" className="block text-sm text-lilac">
            O código fica abaixo do QR Code no ingresso (ex: A3F9-2KQ7).
          </label>
          <input
            id="manual-code"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value.toUpperCase())}
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="go"
            maxLength={20}
            placeholder="XXXX-XXXX"
            className="h-16 w-full rounded-2xl bg-night px-5 text-center font-mono text-2xl font-bold tracking-[0.2em] text-cream ring-1 ring-white/20 placeholder:text-white/20 focus:outline-none focus:ring-2 focus:ring-pink"
          />
          <button
            type="submit"
            disabled={!manualCode.trim() || pending}
            className="h-14 w-full rounded-full bg-pink font-display text-base font-bold text-night disabled:opacity-50"
          >
            Validar entrada
          </button>
        </form>
      </BottomSheet>

      {/* Folha: últimas leituras */}
      <BottomSheet open={sheet === "recent"} onClose={() => setSheet("none")} title="Últimas leituras">
        {recent.length === 0 ? (
          <p className="py-6 text-center text-sm text-lilac">Nenhuma leitura ainda.</p>
        ) : (
          <ul className="max-h-[50dvh] divide-y divide-white/10 overflow-y-auto">
            {recent.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-3">
                <span aria-hidden className={cn("size-3 shrink-0 rounded-full", TONE_BG[s.tone])} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold uppercase">{s.title}</p>
                  {s.detail && <p className="truncate text-xs text-lilac">{s.detail}</p>}
                </div>
                <time className="text-xs text-lilac tabular-nums" dateTime={new Date(s.at).toISOString()}>
                  {formatTime(new Date(s.at).toISOString())}
                </time>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-center text-xs text-lilac/70">
          {count} entrada(s) liberada(s) por este aparelho nesta sessão.
        </p>
      </BottomSheet>

      {/* Overlay do resultado */}
      <AnimatePresence>
        {result && (
          <ResultOverlay key={result.key} view={result.view} duration={result.duration} onDismiss={dismiss} reduceMotion={Boolean(reduceMotion)} />
        )}
      </AnimatePresence>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Subcomponentes
// ---------------------------------------------------------------------------

function Viewfinder({ pending, reduceMotion }: { pending: boolean; reduceMotion: boolean }) {
  const corner = "absolute size-10 border-pink";
  return (
    <div className="flex flex-col items-center gap-5">
      <div className="relative aspect-square w-[min(72vw,52dvh,340px)] rounded-3xl shadow-[0_0_0_100vmax_rgb(0_0_0/0.45)]">
        <span className={cn(corner, "top-0 left-0 rounded-tl-3xl border-t-[6px] border-l-[6px]")} />
        <span className={cn(corner, "top-0 right-0 rounded-tr-3xl border-t-[6px] border-r-[6px]")} />
        <span className={cn(corner, "bottom-0 left-0 rounded-bl-3xl border-b-[6px] border-l-[6px]")} />
        <span className={cn(corner, "right-0 bottom-0 rounded-br-3xl border-r-[6px] border-b-[6px]")} />
        {!reduceMotion && !pending && (
          // Caixa do tamanho da mira com a linha no topo; anima só transform (translateY 0→100%).
          <div className="pointer-events-none absolute inset-x-4 inset-y-4 overflow-hidden" aria-hidden>
            <motion.div
              className="absolute inset-0"
              initial={{ y: "0%" }}
              animate={{ y: "100%" }}
              transition={{ duration: 1.8, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" }}
            >
              <span className="block h-0.5 rounded-full bg-pink shadow-[0_0_16px_4px_rgb(255_95_200/0.6)]" />
            </motion.div>
          </div>
        )}
        {pending && (
          <div className="absolute inset-0 grid place-items-center rounded-3xl bg-black/40">
            <span className="size-14 animate-spin rounded-full border-4 border-white/25 border-t-pink" />
          </div>
        )}
      </div>
      <p className="rounded-full bg-black/60 px-4 py-2 text-sm font-semibold backdrop-blur" role="status" aria-live="polite">
        {pending ? "Validando…" : "Aponte para o QR Code do ingresso"}
      </p>
    </div>
  );
}

function IdleCard({ onStart, onManual }: { onStart: () => void; onManual: () => void }) {
  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-5 text-center">
      <div className="grid size-24 place-items-center rounded-3xl bg-pink/15 text-pink ring-1 ring-pink/40">
        <svg viewBox="0 0 24 24" className="size-12" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
          <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 12h8" strokeLinecap="round" />
        </svg>
      </div>
      <h1 className="font-display text-2xl font-black uppercase leading-tight">Leitor de ingressos</h1>
      <p className="text-sm text-lilac">
        Toque para abrir a câmera. A tela fica acesa enquanto o leitor estiver aberto.
      </p>
      <button
        type="button"
        onClick={onStart}
        className="h-16 w-full rounded-full bg-pink font-display text-lg font-bold text-night shadow-pink active:scale-[0.98]"
      >
        Iniciar leitura
      </button>
      <button type="button" onClick={onManual} className="h-12 text-sm font-bold text-lilac underline underline-offset-4">
        Digitar código manualmente
      </button>
    </div>
  );
}

function CameraProblem({
  phase,
  onRetry,
  onManual,
}: {
  phase: "denied" | "insecure" | "nocamera" | "error";
  onRetry: () => void;
  onManual: () => void;
}) {
  const content = {
    denied: {
      title: "Câmera bloqueada",
      body: (
        <>
          <p>Permita o acesso à câmera para ler os QR Codes:</p>
          <ul className="mt-3 space-y-2 text-left">
            <li>
              <strong className="text-cream">Android (Chrome):</strong> toque no ícone ao lado do endereço → Permissões →
              Câmera → Permitir.
            </li>
            <li>
              <strong className="text-cream">iPhone (Safari):</strong> toque em “aA” na barra de endereço → Ajustes do
              Site → Câmera → Permitir. Ou em Ajustes → Safari → Câmera.
            </li>
          </ul>
          <p className="mt-3">Depois toque em “Tentar de novo”.</p>
        </>
      ),
    },
    insecure: {
      title: "Conexão sem HTTPS",
      body: (
        <p>
          Os navegadores só liberam a câmera em sites seguros (<strong className="text-cream">https://</strong>). Abra o
          painel pelo endereço oficial com HTTPS. Enquanto isso, use a digitação do código.
        </p>
      ),
    },
    nocamera: {
      title: "Nenhuma câmera encontrada",
      body: <p>Não encontramos uma câmera disponível neste aparelho. Feche outros apps que estejam usando a câmera.</p>,
    },
    error: {
      title: "Não foi possível abrir a câmera",
      body: <p>Feche outros apps que estejam usando a câmera e tente de novo.</p>,
    },
  }[phase];

  return (
    <div role="alert" className="w-full max-w-sm rounded-3xl bg-grape/90 p-6 text-center ring-1 ring-white/10">
      <p className="font-display text-xl font-black uppercase text-warning">{content.title}</p>
      <div className="mt-3 text-sm text-lilac">{content.body}</div>
      <div className="mt-5 flex flex-col gap-2">
        {phase !== "insecure" && (
          <button type="button" onClick={onRetry} className="h-14 rounded-full bg-pink font-display font-bold text-night">
            Tentar de novo
          </button>
        )}
        <button type="button" onClick={onManual} className="h-14 rounded-full bg-white/10 font-bold ring-1 ring-white/15">
          Digitar código
        </button>
      </div>
    </div>
  );
}

function ResultOverlay({
  view,
  duration,
  onDismiss,
  reduceMotion,
}: {
  view: View;
  duration: number | null;
  onDismiss: () => void;
  reduceMotion: boolean;
}) {
  return (
    <motion.div
      role="alertdialog"
      aria-live="assertive"
      aria-label={view.title}
      onClick={onDismiss}
      className={cn(
        "fixed inset-0 z-[60] flex cursor-pointer flex-col items-center justify-center px-6 text-center text-night",
        TONE_BG[view.tone],
      )}
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 1.04 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0.05 : 0.14 }}
    >
      <motion.div
        initial={reduceMotion ? false : { scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 500, damping: 26 }}
        className="grid size-28 place-items-center rounded-full bg-night/15"
      >
        <ResultIcon tone={view.tone} />
      </motion.div>

      <p className="mt-6 font-display text-[clamp(2.4rem,13vw,5rem)] leading-[0.95] font-black uppercase tracking-tight text-balance">
        {view.title}
      </p>
      {view.name && (
        <>
          {/* Ingresso não é nominal: é o nome de quem COMPROU (não precisa bater com o documento). */}
          <p className="mt-5 text-xs font-bold tracking-widest uppercase opacity-70">Comprador</p>
          <p className="max-w-full text-2xl font-extrabold break-words sm:text-3xl">{view.name}</p>
        </>
      )}
      <div className="mt-3 space-y-1 text-lg font-semibold opacity-85">
        {view.lines.map((l) => (
          <p key={l}>{l}</p>
        ))}
      </div>

      {view.title === "Sessão expirada" ? (
        <Link
          href="/admin/login?next=%2Fadmin%2Fscanner"
          onClick={(e) => e.stopPropagation()}
          className="mt-8 inline-flex h-14 items-center rounded-full bg-night px-8 font-display font-bold text-cream"
        >
          Entrar novamente
        </Link>
      ) : (
        <p className="mt-10 text-sm font-bold uppercase tracking-widest opacity-70">Toque para continuar</p>
      )}

      {duration && (
        <motion.span
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-2 origin-left bg-night/30"
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: duration / 1000, ease: "linear" }}
        />
      )}
    </motion.div>
  );
}

function BottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="backdrop"
            className="fixed inset-0 z-40 bg-black/60"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />
          <motion.div
            key="sheet"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-lg rounded-t-[2rem] bg-grape px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] ring-1 ring-white/10"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 420, damping: 38 }}
          >
            <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-white/20" aria-hidden />
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                className="grid size-11 place-items-center rounded-full bg-white/10 text-lg"
                aria-label="Fechar"
              >
                ×
              </button>
            </div>
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function ControlButton({
  label,
  onClick,
  children,
  active,
  primary,
  badge,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  active?: boolean;
  primary?: boolean;
  badge?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "relative flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-1 text-[10px] font-bold uppercase tracking-wide backdrop-blur transition-colors active:scale-95",
        primary ? "bg-pink text-night" : active ? "bg-cream text-night" : "bg-white/10 text-cream",
      )}
    >
      <span className="size-6" aria-hidden>
        {children}
      </span>
      <span className="max-w-full truncate leading-tight">{label}</span>
      {badge ? (
        <span className="absolute top-1 right-1 grid min-w-5 place-items-center rounded-full bg-pink px-1 text-[10px] text-night">
          {badge}
        </span>
      ) : null}
    </button>
  );
}

// ---- Ícones (inline, sem dependências) ----

const iconProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  className: "size-6",
};

function ResultIcon({ tone }: { tone: Tone }) {
  return (
    <svg viewBox="0 0 24 24" className="size-16" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {tone === "ok" ? (
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      ) : tone === "error" ? (
        <path d="M6 6l12 12M18 6L6 18" />
      ) : (
        <path d="M12 7v6M12 17.5v.01" />
      )}
    </svg>
  );
}

function KeyIcon() {
  return (
    <svg {...iconProps}>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" />
    </svg>
  );
}
function TorchIcon() {
  return (
    <svg {...iconProps}>
      <path d="M8 2h8l-1 6H9L8 2ZM9 8v12a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1V8M12 12v2" />
    </svg>
  );
}
function SwitchIcon() {
  return (
    <svg {...iconProps}>
      <path d="M20 7h-9M20 7l-3-3M20 7l-3 3M4 17h9M4 17l3 3M4 17l3-3" />
    </svg>
  );
}
function ListIcon() {
  return (
    <svg {...iconProps}>
      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
    </svg>
  );
}
function SoundIcon() {
  return (
    <svg {...iconProps}>
      <path d="M11 5 6 9H3v6h3l5 4V5ZM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
    </svg>
  );
}
function MuteIcon() {
  return (
    <svg {...iconProps}>
      <path d="M11 5 6 9H3v6h3l5 4V5ZM22 9l-6 6M16 9l6 6" />
    </svg>
  );
}
