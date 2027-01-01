import { useState, useEffect } from "react";
export function useReport<T>(view: string) {
  const [data, setData] = useState<T[]>([]);
  const [revision, setRevision] = useState(0);
  const [status, setStatus] = useState("Loading…");
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/admin/reports?view=" + view, {
      cache: "no-store",
      signal: ctrl.signal,
    })
      .then((r) => r.json())
      .then((r) => {
        if (!r.success) throw Error(r.error?.message || "Report unavailable");
        if (!ctrl.signal.aborted) {
          setData(r.data);
          setStatus("");
        }
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setStatus(e.message);
      });
    return () => ctrl.abort();
  }, [view, revision]);
  return {
    data,
    status,
    refresh: () => {
      setData([]);
      setStatus("Loading…");
      setRevision((n) => n + 1);
    },
  };
}
