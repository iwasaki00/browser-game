import { collection } from "./progress.ts";
import type { Entry } from "./bank.ts";
import type { Log } from "./journey.ts";
import { status } from "./journey.ts";
export function badges(bank: Entry[], logs: Log[], done: number[]) {
  const n = new Set(
    bank.filter((a) => status(a, logs, []) >= 2).map((a) => a.id),
  ).size;
  const shapes = [...collection(bank, logs).values()];
  const found = shapes.filter((x) => x >= 2).length;
  const lessons = new Set(
    done.filter((i) => Number.isInteger(i) && i >= 0 && i < 10),
  ).size;
  return [
    ...[1, 10, 50, 130].map((goal) => ({
      name: goal === 1 ? "初クリア" : goal + "問クリア",
      value:
        goal === 130
          ? new Set(
              bank
                .filter((a) => !a.dual && status(a, logs, []) >= 2)
                .map((a) => a.id),
            ).size
          : n,
      goal,
    })),
    { name: "ヒントなし", value: shapes.includes(3) ? 1 : 0, goal: 1 },
    { name: "図形コレクター", value: found, goal: 10 },
    { name: "全レッスン", value: lessons, goal: 10 },
  ];
}
export function medals(bank: Entry[], logs: Log[], done: number[]) {
  return (
    '<h2>達成記録</h2><div id="badges">' +
    badges(bank, logs, done)
      .map(({ name, value, goal }) =>
        value >= goal
          ? '<span class="earned">✓ ' + name + "</span>"
          : "<span>◇ " + name + "<br>" + value + " / " + goal + "</span>",
      )
      .join("") +
    "</div>"
  );
}
