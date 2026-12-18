import { doorFor, doorsFor, ROLE_NAME, WHO_CAN } from "../engine/access";
import type { Role } from "../engine/room";
import { href, type Route } from "../lib/router";

/** Shown instead of a screen the person's role does not use. It says who does, and what they can do instead. */
export function NotForYou({ route, role }: { route: Route; role: Role }) {
  const door = doorFor(route);
  const mine = doorsFor(role).slice(0, 4);
  return (
    <div className="mx-auto max-w-3xl px-4 py-16">
      <h1 className="text-4xl">That is not your part of the kitchen</h1>
      <p className="mt-4 text-lg">
        <strong>{door?.label ?? "This screen"}</strong> is for {WHO_CAN[route] ?? "someone else in the family"}. You are signed in as <strong>{ROLE_NAME[role]}</strong>.
      </p>
      <p className="mt-2 text-kadhai-soft">Nothing is wrong. Each person only sees what they can do, so the app stays easy to follow.</p>
      <h2 className="mt-8 text-2xl">What you can do</h2>
      <ul className="m-0 mt-3 grid list-none gap-3 p-0 sm:grid-cols-2">
        {mine.map((d) => (
          <li key={d.r}><a className="ticket block bg-paper p-4 no-underline" href={href(d.r)}><span className="font-display text-xl">{d.label}</span><span className="mt-1 block text-sm text-kadhai-soft">{d.job}</span></a></li>
        ))}
      </ul>
    </div>
  );
}
