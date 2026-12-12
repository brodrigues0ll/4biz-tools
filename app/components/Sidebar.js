"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";

const NAV = [
  {
    href: "/",
    label: "Abrir Chamados",
    permKey: "abertura",
    icon: (
      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
      </svg>
    ),
  },
  {
    href: "/close",
    label: "Encerrar Chamados",
    permKey: "encerramento",
    icon: (
      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
      </svg>
    ),
  },
  {
    href: "/reactivate",
    label: "Reativar Chamados",
    permKey: "reativacao",
    icon: (
      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
      </svg>
    ),
  },
  {
    href: "/templates",
    label: "Templates",
    permKey: "templateEncerramento",
    icon: (
      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    ),
  },
  {
    href: "/schedule",
    label: "Agendamentos",
    permKey: "agendamentos",
    icon: (
      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    href: "/bots",
    label: "Bots",
    permKey: "agendamentos",
    icon: <img src="/robot.svg" className="w-4 h-4 invert opacity-60" alt="" />,
  },
  {
    href: "/notifications",
    label: "Notificações",
    permKey: "agendamentos",
    icon: (
      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
      </svg>
    ),
  },
  {
    href: "/settings",
    label: "Configurações",
    permKey: null,
    icon: (
      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
  },
  {
    href: "/tutorial",
    label: "Tutorial",
    permKey: null,
    icon: (
      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
      </svg>
    ),
  },
];

function UserBlock({ user }) {
  if (!user) return null;
  const initials = (user.name || "?")
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  return (
    <div className="border-t border-gray-800 p-3">
      <div className="flex items-center gap-2.5 px-2 py-2 rounded-lg">
        <div className="w-7 h-7 rounded-full bg-blue-700 flex items-center justify-center shrink-0">
          <span className="text-xs font-bold text-white leading-none">{initials}</span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-gray-200 truncate">{user.name}</p>
          <p className="text-[10px] text-gray-500 truncate">{user.email || user.username}</p>
        </div>
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          title="Sair"
          className="text-gray-600 hover:text-red-400 transition-colors shrink-0"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
          </svg>
        </button>
      </div>
    </div>
  );
}

// Agrupamento da navegação, espelhando files/rework/shared.js (NAV)
const GROUPS = [
  ["Operação", ["/", "/close", "/reactivate"]],
  ["Automação", ["/schedule", "/bots", "/templates"]],
  ["Sistema", ["/notifications", "/settings", "/tutorial"]],
];

function NavLink({ href, label, icon, active, showBadge, unreadCount }) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors border ${
        active
          ? "bg-blue-600/20 text-blue-400 border-blue-600/30"
          : "text-gray-400 hover:text-gray-100 hover:bg-gray-800 border-transparent"
      }`}
    >
      {icon}
      <span className="flex-1">{label}</span>
      {showBadge && (
        <span className="min-w-4 h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold leading-4 text-center">
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      )}
    </Link>
  );
}

function NavGroups({ visibleNav, pathname, unreadCount }) {
  const byHref = Object.fromEntries(visibleNav.map((n) => [n.href, n]));
  return GROUPS.map(([title, hrefs]) => {
    const items = hrefs.map((h) => byHref[h]).filter(Boolean);
    if (!items.length) return null;
    return (
      <div key={title}>
        <p className="px-3 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-widest text-gray-600">{title}</p>
        {items.map(({ href, label, icon }) => {
          const active = pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
          const showBadge = href === "/notifications" && unreadCount > 0;
          return (
            <NavLink key={href} href={href} label={label} icon={icon} active={active} showBadge={showBadge} unreadCount={unreadCount} />
          );
        })}
      </div>
    );
  });
}

export default function Sidebar() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const [unreadCount, setUnreadCount] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);

  const perms   = session?.permissions ?? {};
  const isAdmin = session?.isAdmin ?? false;
  const user    = session?.user ?? null;

  useEffect(() => {
    if (!session) return;
    const load = () => fetch("/api/notifications").then((r) => r.json()).then((d) => setUnreadCount(d.unread || 0)).catch(() => {});
    load();
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, [session]);

  useEffect(() => { setMobileOpen(false); }, [pathname]);

  const visibleNav = NAV.filter(({ permKey }) => {
    if (!permKey) return true;
    return isAdmin || perms[permKey]?.acessar;
  });

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex flex-col w-60 shrink-0 border-r border-gray-800 bg-gray-950 sticky top-0 h-screen">
        <Link href="/" className="px-5 py-5 border-b border-gray-800 flex items-center gap-2.5">
          <img src="/logo-mark.svg" alt="" className="w-9 h-9 shrink-0" />
          <div className="min-w-0">
            <span className="text-sm font-bold text-white leading-tight block">
              auto<span className="text-blue-500">4</span>biz
            </span>
            <span className="text-[10px] text-gray-500">nav.4biz.one</span>
          </div>
        </Link>
        <nav className="flex flex-col gap-0.5 p-3 flex-1 overflow-y-auto">
          <NavGroups visibleNav={visibleNav} pathname={pathname} unreadCount={unreadCount} />
        </nav>
        <UserBlock user={user} />
      </aside>

      {/* Mobile top bar + menu colapsável */}
      <header className="lg:hidden sticky top-0 z-50 border-b border-gray-800 bg-gray-950/95 backdrop-blur">
        <div className="flex items-center justify-between px-4 py-2.5">
          <Link href="/" className="flex items-center gap-2 text-sm font-bold text-white">
            <img src="/logo-mark.svg" alt="" className="w-7 h-7" />
            <span>auto<span className="text-blue-500">4</span>biz</span>
          </Link>
          <div className="flex items-center gap-1">
            <button
              onClick={() => signOut({ callbackUrl: "/login" })}
              title="Sair"
              className="p-2 text-gray-600 hover:text-red-400 transition-colors"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
            </button>
            <button
              type="button"
              aria-label="Abrir menu"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((v) => !v)}
              className="p-2 rounded-lg border border-gray-800 text-gray-300 hover:bg-gray-800"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
          </div>
        </div>
        {mobileOpen && (
          <nav className="max-h-[75vh] overflow-y-auto border-t border-gray-800 p-3 pb-4 flex flex-col gap-0.5">
            <NavGroups visibleNav={visibleNav} pathname={pathname} unreadCount={unreadCount} />
          </nav>
        )}
      </header>
    </>
  );
}
