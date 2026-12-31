"use client";

import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, ReferenceLine, BarChart, Bar, Cell, LabelList,
} from "recharts";
import { useEffect, useState } from "react";
import { fmtDate, inrCompact, numCompact } from "@/lib/format";

// Chart palettes mirror the CSS tokens (Recharts takes SVG attribute values,
// which can't use var()). The hook re-reads the active theme off <html
// data-theme> so toggling Day/Night repaints charts without a reload.
const DARK = {
  grid: "#2c2c2a", axis: "#383835", muted: "#898781", ink2: "#c3c2b7",
  s1: "#3987e5", s2: "#d95926", deemph: "#57564f", surface: "#1a1a19",
  tooltipBg: "#232322", cursor: "#ffffff08",
};
const LIGHT = {
  grid: "#e4e2db", axis: "#d8d6cc", muted: "#807d72", ink2: "#514f46",
  s1: "#1e6fd6", s2: "#c2500f", deemph: "#b3b1a6", surface: "#ffffff",
  tooltipBg: "#ffffff", cursor: "#00000008",
};

function useChartColors() {
  const [light, setLight] = useState(false);
  useEffect(() => {
    const apply = () => setLight(document.documentElement.dataset.theme === "light");
    apply();
    const obs = new MutationObserver(apply);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);
  return light ? LIGHT : DARK;
}

// Tiny sparkline for stat tiles — de-emphasis line, accent end dot.
export function Sparkline({ data }: { data: number[] }) {
  const c = useChartColors();
  const rows = data.map((v, i) => ({ i, v, mark: i === data.length - 1 ? v : null }));
  return (
    <ResponsiveContainer width={90} height={30}>
      <LineChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
        <XAxis dataKey="i" hide />
        <YAxis hide domain={["dataMin", "dataMax"]} />
        <Line type="monotone" dataKey="v" stroke={c.deemph} strokeWidth={1.5} dot={false} connectNulls={false} />
        <Line type="monotone" dataKey="mark" stroke="none" isAnimationActive={false} connectNulls={false} activeDot={false} dot={{ r: 2.5, fill: c.s1, stroke: c.surface, strokeWidth: 1 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

// Two-series INR trend (e.g. revenue vs spend) — one shared axis.
// Optional prior-window overlay: pass prevRevenue/prevSpend aligned by index —
// dashed de-emphasis lines answer "is this good?" for ramping accounts.
export function TrendChart({ data, height = 280 }: {
  data: { date: string; revenue: number; spend: number; prevRevenue?: number; prevSpend?: number }[];
  height?: number;
}) {
  const c = useChartColors();
  const axis = { tick: { fill: c.muted, fontSize: 11 }, stroke: c.axis, tickLine: false, axisLine: { stroke: c.axis } } as const;
  const hasPrev = data.some((d) => d.prevRevenue !== undefined);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="date" tickFormatter={fmtDate} tickMargin={6} {...axis} />
        <YAxis tickFormatter={(v: number) => inrCompact(v)} width={58} {...axis} />
        <Tooltip
          contentStyle={{ backgroundColor: c.tooltipBg, border: `1px solid ${c.axis}`, borderRadius: 8, fontSize: 12, padding: "8px 10px" }}
          labelStyle={{ color: c.ink2 }}
          formatter={(v: number | string, name: string) => [inrCompact(Number(v)), name]}
          labelFormatter={(l) => fmtDate(String(l))}
          cursor={{ stroke: c.axis, strokeWidth: 1 }}
        />
        <Legend wrapperStyle={{ fontSize: 12, color: c.ink2 }} iconType="plainline" />
        {hasPrev && (
          <>
            <Line type="monotone" dataKey="priorRevenue" name="Revenue (prior)" stroke={c.deemph} strokeWidth={1.5} strokeDasharray="4 3" dot={false} connectNulls={false} />
            <Line type="monotone" dataKey="priorSpend" name="Spend (prior)" stroke={c.deemph} strokeWidth={1.5} strokeDasharray="4 3" dot={false} connectNulls={false} />
          </>
        )}
        <Line type="monotone" dataKey="revenue" name="Revenue" stroke={c.s1} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: c.surface, strokeWidth: 2 }} />
        <Line type="monotone" dataKey="spend" name="Spend" stroke={c.s2} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: c.surface, strokeWidth: 2 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

// ROAS line: optional daily series (de-emphasis) + 7-day rolling (accent) +
// break-even threshold. Zero-spend days must be null (line gap), never 0× —
// a null day is "no data", not a performance collapse.
export function RoasChart({ data, target = 2.5, height = 240 }: {
  data: { date: string; roas: number | null; roas7?: number | null }[];
  target?: number;
  height?: number;
}) {
  const c = useChartColors();
  const axis = { tick: { fill: c.muted, fontSize: 11 }, stroke: c.axis, tickLine: false, axisLine: { stroke: c.axis } } as const;
  const rolling = data.some((d) => d.roas7 != null);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="date" tickFormatter={fmtDate} tickMargin={6} {...axis} />
        <YAxis tickFormatter={(v: number) => v.toFixed(1) + "×"} width={44} {...axis} />
        <Tooltip
          contentStyle={{ backgroundColor: c.tooltipBg, border: `1px solid ${c.axis}`, borderRadius: 8, fontSize: 12, padding: "8px 10px" }}
          labelStyle={{ color: c.ink2 }}
          formatter={(v: number | string, name: string) => (v == null ? null : [Number(v).toFixed(2) + "×", name])}
          labelFormatter={(l) => fmtDate(String(l))}
          cursor={{ stroke: c.axis, strokeWidth: 1 }}
        />
        {target > 0 && (
          <ReferenceLine y={target} stroke={c.muted} strokeDasharray="4 4"
            label={{ value: "Break-even " + target.toFixed(2) + "×", fill: c.muted, fontSize: 10, position: "insideTopRight" }} />
        )}
        <Legend wrapperStyle={{ fontSize: 12, color: c.ink2 }} iconType="plainline" />
        <Line type="monotone" dataKey="roas" name={rolling ? "Daily" : "ROAS"} stroke={rolling ? c.deemph : c.s1} strokeWidth={rolling ? 1.5 : 2} dot={false} activeDot={{ r: 4, stroke: c.surface, strokeWidth: 2 }} connectNulls={false} />
        {rolling && (
          <Line type="monotone" dataKey="roas7" name="7-day rolling" stroke={c.s1} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: c.surface, strokeWidth: 2 }} connectNulls={false} />
        )}
      </LineChart>
    </ResponsiveContainer>
  );
}

// Funnel stage conversion vs benchmark — emphasis form (actual = accent, benchmark = gray).
export function FunnelRatesChart({ data, height = 240 }: {
  data: { stage: string; actual: number; benchmark: number }[];
  height?: number;
}) {
  const c = useChartColors();
  const axis = { tick: { fill: c.ink2, fontSize: 11 }, stroke: c.axis, tickLine: false, axisLine: { stroke: c.axis } } as const;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barGap={2}>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="stage" {...axis} interval={0} />
        <YAxis tickFormatter={(v: number) => v + "%"} width={44} {...axis} />
        <Tooltip
          contentStyle={{ backgroundColor: c.tooltipBg, border: `1px solid ${c.axis}`, borderRadius: 8, fontSize: 12, padding: "8px 10px" }}
          labelStyle={{ color: c.ink2 }}
          formatter={(v: number | string, name: string) => [Number(v).toFixed(1) + "%", name]}
          cursor={{ fill: c.cursor }}
        />
        <Legend wrapperStyle={{ fontSize: 12, color: c.ink2 }} iconType="circle" />
        <Bar dataKey="actual" name="Actual" fill={c.s1} barSize={18} radius={[4, 4, 0, 0]} />
        <Bar dataKey="benchmark" name="Benchmark" fill={c.deemph} barSize={18} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

// Horizontal single-hue bars with value labels at the tip.
// `kind` picks the value format — functions can't cross the server/client boundary.
export function HBarChart({ data, height = 260, kind = "num", color }: {
  data: { name: string; value: number; fill?: string }[];
  height?: number;
  kind?: "num" | "roas";
  color?: string;
}) {
  const c = useChartColors();
  const axis = { tick: { fill: c.muted, fontSize: 11 }, stroke: c.axis, tickLine: false, axisLine: { stroke: c.axis } } as const;
  const fmt = (v: number) => (kind === "roas" ? v.toFixed(2) + "×" : numCompact(v));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 56, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={c.grid} horizontal={false} />
        <XAxis type="number" tickFormatter={(v: number) => numCompact(v)} {...axis} />
        <YAxis type="category" dataKey="name" width={150} tick={{ fill: c.ink2, fontSize: 11 }} tickLine={false} axisLine={{ stroke: c.axis }} />
        <Tooltip
          contentStyle={{ backgroundColor: c.tooltipBg, border: `1px solid ${c.axis}`, borderRadius: 8, fontSize: 12, padding: "8px 10px" }}
          labelStyle={{ color: c.ink2 }}
          formatter={(v: number | string) => [fmt(Number(v)), ""]}
          cursor={{ fill: c.cursor }}
        />
        <Bar dataKey="value" barSize={18} radius={[0, 4, 4, 0]}>
          {data.map((d, i) => (
            <Cell key={i} fill={d.fill ?? color ?? c.s1} />
          ))}
          <LabelList dataKey="value" position="right" formatter={(v: number) => fmt(v)} fill={c.ink2} fontSize={11} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

// Spend share mini-bar (inline in tables).
export function ShareBar({ pct: p }: { pct: number }) {
  const c = useChartColors();
  return (
    <div className="h-1.5 w-24 rounded bg-surface2 overflow-hidden">
      <div className="h-full rounded" style={{ width: Math.min(100, p) + "%", background: c.s1 }} />
    </div>
  );
}
