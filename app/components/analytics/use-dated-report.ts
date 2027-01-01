"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadProblem } from "@/app/components/analytics/details-sheet";
import { rangeProblem } from "@/lib/playtime";

/** A report for dates the owner picks. Only the newest request counts. */
export function useDatedReport<T>(fetcher: (vendorId: number, from: string, to: string) => Promise<T>, vendorId: number, first: { from: string; to: string }) {
  const [dates, setDates] = useState(first);
  const [report, setReport] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const start = useRef(first);

  const show = useCallback(
    async (from: string, to: string) => {
      setDates({ from, to });
      const problem = rangeProblem(from, to);
      if (problem) return setError(problem);
      if (!vendorId) return;
      const request = ++latest.current;
      setLoading(true);
      setError(null);
      try {
        const next = await fetcher(vendorId, from, to);
        if (request === latest.current) setReport(next);
      } catch (e) {
        if (request !== latest.current) return;
        setReport(null);
        setError(loadProblem(e));
      } finally {
        if (request === latest.current) setLoading(false);
      }
    },
    [fetcher, vendorId],
  );

  useEffect(() => {
    show(start.current.from, start.current.to);
  }, [show]);

  return { ...dates, setDates: (from: string, to: string) => setDates({ from, to }), show, report, loading, error };
}
