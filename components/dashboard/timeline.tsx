import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatTime } from "@/lib/utils/date";
import type { TimelineItem } from "@/lib/dashboard/hoy";

const STATUS_STYLES: Record<string, string> = {
  COMPLETED: "line-through text-muted-foreground",
  CANCELLED: "line-through text-muted-foreground/60",
};

export function Timeline({ items }: { items: TimelineItem[] }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
          Timeline del día
        </CardTitle>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Día sin elementos.</p>
        ) : (
          <ol className="relative space-y-4 border-l pl-5">
            {items.map((item) => (
              <li key={`${item.type}-${item.id}`} className="relative">
                <span
                  className={`absolute -left-[26px] top-1 size-2.5 rounded-full border-2 border-background ${
                    item.status === "COMPLETED"
                      ? "bg-emerald-500"
                      : item.status === "CANCELLED"
                        ? "bg-zinc-400"
                        : item.type === "event"
                          ? "bg-blue-500"
                          : "bg-amber-500"
                  }`}
                />
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium tabular-nums">{formatTime(item.startAt)}</span>
                  {item.endAt && (
                    <>
                      <span className="text-muted-foreground">→</span>
                      <span className="tabular-nums text-muted-foreground">
                        {formatTime(item.endAt)}
                      </span>
                    </>
                  )}
                  <span className={STATUS_STYLES[item.status] ?? ""}>{item.title}</span>
                  <Badge variant="outline" className="ml-auto">
                    {item.type === "event" ? "Reunión" : "Tarea"}
                  </Badge>
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
