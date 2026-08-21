import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatTime } from "@/lib/utils/date";
import type { TimelineItem } from "@/lib/dashboard/hoy";

export function UpcomingList({ items }: { items: TimelineItem[] }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
          Después
        </CardTitle>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No hay más elementos planificados para hoy.
          </p>
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 text-sm">
                <span className="w-12 shrink-0 font-medium tabular-nums">
                  {formatTime(item.startAt)}
                </span>
                <span>{item.title}</span>
                <Badge variant="outline" className="ml-auto">
                  {item.type === "event" ? "Reunión" : "Tarea"}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
