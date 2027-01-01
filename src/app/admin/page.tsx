'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import type { Session } from '@supabase/supabase-js';

type Reservation = {
  id: string;
  folio: string;
  name: string;
  phone: string;
  guests: number;
  mode: 'reserve' | 'express';
  date_text: string;
  time_text: string;
  notes: string | null;
  status: 'pendiente' | 'confirmada' | 'cancelada';
  created_at: string;
};

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
const TIME_SLOTS = ['1:30 PM', '2:00 PM', '2:30 PM', '3:00 PM', '3:30 PM', '4:30 PM', '6:00 PM', '7:15 PM'];

function getTodayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getTodayReadable(): string {
  const now = new Date();
  return `${now.getDate()} de ${MONTH_NAMES[now.getMonth()]} ${now.getFullYear()}`;
}

function formatDateText(dateISO: string): string {
  if (!dateISO) return getTodayReadable();
  const [y, m, d] = dateISO.split('-').map(Number);
  return `${d} de ${MONTH_NAMES[m - 1]} ${y}`;
}

function isTodayReservation(dateText: string, todayReadable: string, todayISO: string): boolean {
  const lower = (dateText || '').toLowerCase();
  return (
    lower.includes('hoy') ||
    (todayReadable !== '' && dateText === todayReadable) ||
    (todayISO !== '' && dateText === todayISO)
  );
}

function cleanPhoneForWA(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length === 10 ? `52${digits}` : digits;
}

function buildWhatsAppText(r: Reservation): string {
  const detalle = `#${r.folio} para ${r.guests} personas (${r.date_text} • ${r.time_text})`;
  if (r.status === 'confirmada') {
    return `Hola ${r.name}, de El Asadero del Pibe: tu mesa ${detalle} está confirmada.`;
  }
  if (r.status === 'cancelada') {
    return `Hola ${r.name}, de El Asadero del Pibe: tu reservación ${detalle} fue cancelada. Si quieres reagendar, responde a este mensaje.`;
  }
  return `Hola ${r.name}, de El Asadero del Pibe: recibimos tu solicitud ${detalle}. Aún está pendiente, te avisamos en cuanto quede confirmada.`;
}

export default function AdminPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [filter, setFilter] = useState<'todas' | 'hoy' | 'pendiente' | 'confirmada' | 'cancelada'>('todas');
  const [search, setSearch] = useState('');

  // Modal + Nueva Reserva (Walk-in / Teléfono)
  const [newOpen, setNewOpen] = useState(false);
  const [newMode, setNewMode] = useState<'reserve' | 'express'>('reserve');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newGuests, setNewGuests] = useState('2');
  const [newDateISO, setNewDateISO] = useState('');
  const [newTime, setNewTime] = useState('2:00 PM');
  const [newStatus, setNewStatus] = useState<Reservation['status']>('confirmada');
  const [newNotes, setNewNotes] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const [todayISO, setTodayISO] = useState('');
  const [todayReadable, setTodayReadable] = useState('');

  useEffect(() => {
    const tISO = getTodayISO();
    setTodayISO(tISO);
    setNewDateISO(tISO);
    setTodayReadable(getTodayReadable());
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  const fetchReservations = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    const { data } = await supabase
      .from('reservations')
      .select('*')
      .order('created_at', { ascending: false });
    if (data) setReservations(data as Reservation[]);
    if (showSpinner) setRefreshing(false);
  }, []);

  useEffect(() => {
    if (!session) return;
    fetchReservations();
    const interval = setInterval(() => fetchReservations(false), 15000);
    return () => clearInterval(interval);
  }, [session, fetchReservations]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password: password.trim(),
    });
    setAuthSubmitting(false);
    if (error) setAuthError('Correo o contraseña incorrectos.');
  }

  async function updateStatus(id: string, status: Reservation['status']) {
    setBusyId(id);
    const { error } = await supabase.from('reservations').update({ status }).eq('id', id);
    if (!error) {
      setReservations((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    }
    setBusyId(null);
  }

  async function deleteReservation(id: string) {
    if (!window.confirm('¿Eliminar esta reservación?')) return;
    setBusyId(id);
    const { error } = await supabase.from('reservations').delete().eq('id', id);
    if (!error) {
      setReservations((prev) => prev.filter((r) => r.id !== id));
    }
    setBusyId(null);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setCreateError('');

    const folio = `PIBE-${Math.floor(1000 + Math.random() * 9000)}`;
    const date_text = newMode === 'express' ? 'Hoy (Walk-in)' : formatDateText(newDateISO);
    const time_text = newMode === 'express' ? 'Ahora' : newTime;

    const { error } = await supabase.from('reservations').insert({
      folio,
      name: newName.trim(),
      phone: newPhone.trim() || 'Sin teléfono',
      guests: parseInt(newGuests, 10),
      mode: newMode,
      date_text,
      time_text,
      notes: newNotes.trim() || null,
      status: newStatus,
    });

    setCreating(false);

    if (error) {
      setCreateError('No se pudo guardar. Revisa los datos e intenta de nuevo.');
      return;
    }

    setNewName('');
    setNewPhone('');
    setNewGuests('2');
    setNewNotes('');
    setNewOpen(false);
    fetchReservations(false);
  }

  const kpis = useMemo(() => {
    const pendientes = reservations.filter((r) => r.status === 'pendiente').length;
    const confirmadasHoy = reservations.filter(
      (r) => r.status === 'confirmada' && isTodayReservation(r.date_text, todayReadable, todayISO)
    );
    const comensalesHoy = confirmadasHoy.reduce((sum, r) => sum + (Number(r.guests) || 0), 0);
    const confirmadasTotal = reservations.filter((r) => r.status === 'confirmada').length;
    return {
      total: reservations.length,
      pendientes,
      confirmadasHoyCount: confirmadasHoy.length,
      comensalesHoy,
      confirmadasTotal,
    };
  }, [reservations, todayReadable, todayISO]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reservations.filter((r) => {
      if (filter === 'hoy' && !isTodayReservation(r.date_text, todayReadable, todayISO)) return false;
      if (['pendiente', 'confirmada', 'cancelada'].includes(filter) && r.status !== filter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.folio.toLowerCase().includes(q) ||
        (r.notes || '').toLowerCase().includes(q)
      );
    });
  }, [reservations, filter, search, todayReadable, todayISO]);

  const statusStyles: Record<Reservation['status'], string> = {
    pendiente: 'bg-amber-500/15 text-amber-300 border-amber-400/35',
    confirmada: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35',
    cancelada: 'bg-red-500/15 text-red-300 border-red-400/30',
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0A09] text-[#C2B9AC] flex items-center justify-center p-8 text-sm">
        Cargando panel...
      </div>
    );
  }

  if (!session) {
    return (
      <main className="min-h-screen bg-[#0B0A09] text-[#F6F1E8] flex items-center justify-center p-4 font-sans antialiased">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm bg-[#151210] border border-[#C5A059]/30 rounded-2xl p-6 sm:p-7 space-y-4 shadow-2xl"
        >
          <div className="flex flex-col items-center text-center mb-2">
            <img
              src="/img/logo.jpeg"
              alt="Logo El Asadero del Pibe"
              className="w-14 h-14 rounded-2xl object-cover border border-[#C5A059]/45 bg-[#F5F0E6] shadow-md mb-3"
            />
            <p className="text-[10px] uppercase tracking-[0.26em] text-[#C5A059] font-semibold">
              Panel de Encargados
            </p>
            <h1 className="text-2xl font-serif font-semibold mt-1">El Asadero del Pibe</h1>
          </div>

          <input
            type="email"
            required
            placeholder="Correo del encargado"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full bg-[#0B0A09] border border-[#C5A059]/25 rounded-xl px-3.5 py-3 text-sm text-[#F6F1E8] focus:outline-none focus:border-[#C5A059]"
          />
          <input
            type="password"
            required
            placeholder="Contraseña"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full bg-[#0B0A09] border border-[#C5A059]/25 rounded-xl px-3.5 py-3 text-sm text-[#F6F1E8] focus:outline-none focus:border-[#C5A059]"
          />
          {authError && <p className="text-xs text-red-400">{authError}</p>}
          <button
            type="submit"
            disabled={authSubmitting}
            className="w-full py-3.5 bg-[#1B4332] hover:bg-[#245741] disabled:opacity-60 rounded-xl text-xs uppercase tracking-wider font-semibold border border-[#C5A059]/40 cursor-pointer transition"
          >
            {authSubmitting ? 'Entrando...' : 'Entrar al Panel'}
          </button>

          <div className="pt-1 text-center">
            <Link href="/" className="text-xs text-[#C5A059]/80 hover:text-[#E2C589] underline underline-offset-4">
              ← Volver a la página principal
            </Link>
          </div>
        </form>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0A09] text-[#F6F1E8] font-sans antialiased pb-14">
      <header className="sticky top-0 z-30 bg-[#0B0A09]/92 backdrop-blur-xl border-b border-[#C5A059]/20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 sm:h-20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/img/logo.jpeg"
              alt="Logo El Asadero del Pibe"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-cover border border-[#C5A059]/45 bg-[#F5F0E6] shrink-0"
            />
            <div className="truncate">
              <h1 className="font-serif text-base sm:text-xl font-bold leading-none">
                Control de Reservaciones
              </h1>
              <p className="text-[9px] sm:text-[10px] uppercase tracking-[0.22em] text-[#C5A059] mt-1 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                En vivo • {session.user.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fetchReservations(true)}
              className="px-3 py-2 rounded-xl bg-[#151210] border border-white/10 text-xs text-[#F6F1E8] cursor-pointer"
              title="Actualizar"
            >
              {refreshing ? '...' : '↻'}
            </button>
            <button
              type="button"
              onClick={() => setNewOpen(true)}
              className="px-3.5 sm:px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#245741] border border-[#C5A059]/45 text-xs font-semibold cursor-pointer"
            >
              + Nueva
            </button>
            <button
              type="button"
              onClick={() => supabase.auth.signOut()}
              className="px-3 py-2 rounded-xl bg-[#151210] border border-white/10 text-xs text-[#C2B9AC] hover:text-red-300 cursor-pointer"
            >
              Salir
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 sm:pt-7 space-y-5">
        {/* 1. KPIs */}
        <section className="grid grid-cols-3 gap-2.5 sm:gap-4">
          <div className="bg-[#151210] border border-amber-400/25 rounded-2xl p-3.5 sm:p-5">
            <p className="text-[9px] sm:text-[11px] uppercase tracking-wider text-amber-300 font-semibold">
              Pendientes
            </p>
            <p className="font-serif text-2xl sm:text-4xl font-bold text-amber-300 mt-1">
              {kpis.pendientes}
            </p>
            <p className="text-[10px] sm:text-xs text-[#C2B9AC]/70 mt-0.5">Por confirmar</p>
          </div>

          <div className="bg-[#151210] border border-emerald-400/25 rounded-2xl p-3.5 sm:p-5">
            <p className="text-[9px] sm:text-[11px] uppercase tracking-wider text-emerald-300 font-semibold">
              Confirmadas Hoy
            </p>
            <p className="font-serif text-2xl sm:text-4xl font-bold text-emerald-300 mt-1">
              {kpis.confirmadasHoyCount}
            </p>
            <p className="text-[10px] sm:text-xs text-emerald-300/80 mt-0.5">
              {kpis.comensalesHoy} personas
            </p>
          </div>

          <div className="bg-[#151210] border border-[#C5A059]/25 rounded-2xl p-3.5 sm:p-5">
            <p className="text-[9px] sm:text-[11px] uppercase tracking-wider text-[#E2C589] font-semibold">
              Total
            </p>
            <p className="font-serif text-2xl sm:text-4xl font-bold mt-1">{kpis.total}</p>
            <p className="text-[10px] sm:text-xs text-[#C2B9AC]/70 mt-0.5">
              {kpis.confirmadasTotal} confirmadas
            </p>
          </div>
        </section>

        {/* 2. Buscador y Filtros */}
        <section className="space-y-3">
          <input
            type="text"
            placeholder="Buscar por nombre, teléfono, folio o nota..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#151210] border border-[#C5A059]/25 rounded-xl px-4 py-3 text-sm text-[#F6F1E8] placeholder-[#C2B9AC]/45 focus:outline-none focus:border-[#C5A059]"
          />

          <div className="flex overflow-x-auto gap-2 pb-1">
            {[
              { id: 'todas', label: `Todas (${kpis.total})` },
              { id: 'hoy', label: 'Hoy' },
              { id: 'pendiente', label: `Pendientes (${kpis.pendientes})` },
              { id: 'confirmada', label: 'Confirmadas' },
              { id: 'cancelada', label: 'Canceladas' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id as typeof filter)}
                className={`px-3.5 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 border transition cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#1B4332] text-[#F6F1E8] font-semibold border-[#C5A059]/45'
                    : 'bg-[#151210] text-[#C2B9AC] border-white/10 hover:border-[#C5A059]/30'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </section>

        {/* 3. Tarjetas de Reservaciones */}
        <section>
          {filtered.length === 0 ? (
            <div className="bg-[#151210] border border-[#C5A059]/15 rounded-2xl p-10 text-center text-sm text-[#C2B9AC]">
              No hay reservaciones en esta vista.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filtered.map((r) => {
                const waText = encodeURIComponent(buildWhatsAppText(r));
                const hasPhone = r.phone && r.phone !== 'Sin teléfono';
                const busy = busyId === r.id;

                return (
                  <article
                    key={r.id}
                    className="bg-[#151210] border border-[#C5A059]/20 rounded-2xl p-4 flex flex-col justify-between gap-3.5 shadow-lg"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10px] font-semibold tracking-[0.18em] text-[#C5A059] uppercase">
                            #{r.folio} • {r.mode === 'express' ? 'Express / Walk-in' : 'Reservación'}
                          </span>
                          <h2 className="font-serif text-xl font-semibold leading-tight mt-0.5 truncate">
                            {r.name}
                          </h2>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] uppercase font-semibold border shrink-0 ${statusStyles[r.status]}`}
                        >
                          {r.status}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                        <span className="px-2.5 py-1 rounded-lg bg-[#0B0A09] border border-[#C5A059]/25 text-[#E2C589] font-semibold">
                          {r.guests} personas
                        </span>
                        <span className="text-[#F6F1E8] font-medium">
                          {r.date_text} • {r.time_text}
                        </span>
                      </div>

                      {r.notes && (
                        <p className="mt-2.5 text-xs text-[#C2B9AC] bg-[#0B0A09]/80 border-l-2 border-[#C5A059]/60 px-3 py-2 rounded-r-lg">
                          {r.notes}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2 pt-2.5 border-t border-[#C5A059]/12">
                      {hasPhone && (
                        <div className="grid grid-cols-2 gap-2">
                          <a
                            href={`https://wa.me/${cleanPhoneForWA(r.phone)}?text=${waText}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="py-2 rounded-xl bg-[#1B4332]/85 hover:bg-[#1B4332] border border-[#C5A059]/35 text-[11px] font-semibold text-[#F6F1E8] text-center"
                          >
                            WhatsApp ↗
                          </a>
                          <a
                            href={`tel:${r.phone}`}
                            className="py-2 rounded-xl bg-[#0B0A09] border border-white/10 text-[11px] font-semibold text-[#F6F1E8] text-center"
                          >
                            Llamar ({r.phone})
                          </a>
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          disabled={busy || r.status === 'confirmada'}
                          onClick={() => updateStatus(r.id, 'confirmada')}
                          className="py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-35 border border-emerald-400/30 text-[11px] font-semibold text-emerald-300 cursor-pointer"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          disabled={busy || r.status === 'cancelada'}
                          onClick={() => updateStatus(r.id, 'cancelada')}
                          className="py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 disabled:opacity-35 border border-amber-400/25 text-[11px] font-semibold text-amber-300 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => deleteReservation(r.id)}
                          className="py-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 disabled:opacity-35 border border-red-400/25 text-[11px] font-semibold text-red-300 cursor-pointer"
                        >
                          Eliminar
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* 5. Modal + Nueva Reserva */}
      {newOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
          <div onClick={() => setNewOpen(false)} className="fixed inset-0 bg-black/85 backdrop-blur-sm" />
          <div className="relative z-10 w-full sm:max-w-md bg-[#151210] border-t sm:border border-[#C5A059]/35 rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[#C5A059]/15 bg-[#110F0D] flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase tracking-[0.24em] text-[#C5A059] font-semibold">
                  Registro Rápido
                </span>
                <h2 className="font-serif text-xl font-semibold">Nueva Reservación</h2>
              </div>
              <button
                type="button"
                onClick={() => setNewOpen(false)}
                className="w-8 h-8 rounded-full bg-white/5 text-[#C2B9AC] hover:text-[#F6F1E8] cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreate} className="overflow-y-auto p-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-1.5 bg-[#0B0A09] p-1 rounded-xl border border-[#C5A059]/20">
                <button
                  type="button"
                  onClick={() => setNewMode('reserve')}
                  className={`py-2 rounded-lg text-xs cursor-pointer ${
                    newMode === 'reserve'
                      ? 'bg-[#1B4332] text-[#F6F1E8] font-semibold border border-[#C5A059]/40'
                      : 'text-[#C2B9AC]'
                  }`}
                >
                  Por Teléfono
                </button>
                <button
                  type="button"
                  onClick={() => setNewMode('express')}
                  className={`py-2 rounded-lg text-xs cursor-pointer ${
                    newMode === 'express'
                      ? 'bg-[#1B4332] text-[#F6F1E8] font-semibold border border-[#C5A059]/40'
                      : 'text-[#C2B9AC]'
                  }`}
                >
                  Walk-in (Llegó)
                </button>
              </div>

              <input
                type="text"
                required
                placeholder="Nombre del cliente"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full bg-[#0B0A09] border border-[#C5A059]/25 rounded-xl px-3.5 py-3 text-sm text-[#F6F1E8]"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="tel"
                  placeholder="Teléfono (opcional)"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="w-full bg-[#0B0A09] border border-[#C5A059]/25 rounded-xl px-3.5 py-3 text-sm text-[#F6F1E8]"
                />
                <input
                  type="number"
                  required
                  min={1}
                  max={60}
                  value={newGuests}
                  onChange={(e) => setNewGuests(e.target.value)}
                  placeholder="Personas"
                  className="w-full bg-[#0B0A09] border border-[#C5A059]/25 rounded-xl px-3.5 py-3 text-sm text-[#F6F1E8]"
                />
              </div>

              {newMode === 'reserve' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="date"
                    value={newDateISO}
                    onChange={(e) => setNewDateISO(e.target.value)}
                    className="w-full bg-[#0B0A09] border border-white/15 rounded-xl px-3 py-2.5 text-xs text-[#F6F1E8]"
                  />
                  <select
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    className="w-full bg-[#0B0A09] border border-white/15 rounded-xl px-3 py-2.5 text-xs text-[#F6F1E8]"
                  >
                    {TIME_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as Reservation['status'])}
                className="w-full bg-[#0B0A09] border border-white/15 rounded-xl px-3.5 py-3 text-sm text-[#F6F1E8]"
              >
                <option value="confirmada">Estado: Confirmada</option>
                <option value="pendiente">Estado: Pendiente</option>
              </select>

              <input
                type="text"
                placeholder="Nota opcional (ej. mesa 4, cumpleaños)"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                className="w-full bg-[#0B0A09] border border-white/10 rounded-xl px-3.5 py-3 text-sm text-[#F6F1E8]"
              />

              {createError && <p className="text-xs text-red-400">{createError}</p>}

              <button
                type="submit"
                disabled={creating}
                className="w-full py-3.5 bg-[#1B4332] hover:bg-[#245741] disabled:opacity-60 text-xs uppercase tracking-wider font-semibold rounded-xl border border-[#C5A059]/45 cursor-pointer"
              >
                {creating ? 'Guardando...' : 'Guardar Reservación'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}