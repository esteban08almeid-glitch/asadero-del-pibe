'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Session } from '@supabase/supabase-js';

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

export default function AdminPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);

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

  async function fetchReservations() {
    const { data } = await supabase
      .from('reservations')
      .select('*')
      .order('created_at', { ascending: false });
    if (data) setReservations(data as Reservation[]);
  }

  useEffect(() => {
    if (!session) return;
    fetchReservations();
    const interval = setInterval(fetchReservations, 15000);
    return () => clearInterval(interval);
  }, [session]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password: password.trim(),
    });
    if (error) setAuthError(error.message);
  }

  async function updateStatus(id: string, status: Reservation['status']) {
    await supabase.from('reservations').update({ status }).eq('id', id);
    fetchReservations();
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0A09] text-[#F6F1E8] flex items-center justify-center p-8 text-sm">
        Cargando panel...
      </div>
    );
  }

  if (!session) {
    return (
      <main className="min-h-screen bg-[#0B0A09] text-[#F6F1E8] flex items-center justify-center p-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm bg-[#1A1512] border border-[#C5A059]/30 rounded-2xl p-6 space-y-4 shadow-2xl"
        >
          <div>
            <p className="text-[10px] uppercase tracking-widest text-[#C5A059] font-semibold">
              Panel de Encargados
            </p>
            <h1 className="text-2xl font-serif font-semibold mt-1">
              El Asadero del Pibe
            </h1>
          </div>
          <input
            type="email"
            required
            placeholder="Correo del encargado"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full bg-[#0B0A09] border border-[#C5A059]/25 rounded-lg px-3 py-2.5 text-sm text-[#F6F1E8]"
          />
          <input
            type="password"
            required
            placeholder="Contraseña"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full bg-[#0B0A09] border border-[#C5A059]/25 rounded-lg px-3 py-2.5 text-sm text-[#F6F1E8]"
          />
          {authError && <p className="text-xs text-red-400">{authError}</p>}
          <button
            type="submit"
            className="w-full py-3 bg-[#1B4332] hover:bg-[#245741] rounded-lg text-xs uppercase font-semibold cursor-pointer"
          >
            Entrar al Panel
          </button>
        </form>
      </main>
    );
  }

  const pending = reservations.filter((r) => r.status === 'pendiente').length;
  const confirmed = reservations.filter((r) => r.status === 'confirmada').length;

  const statusStyles: Record<Reservation['status'], string> = {
    pendiente: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
    confirmada: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    cancelada: 'bg-red-500/15 text-red-300 border-red-400/30',
  };

  return (
    <main className="min-h-screen bg-[#0B0A09] text-[#F6F1E8] p-4 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between border-b border-[#C5A059]/20 pb-4">
          <div>
            <p className="text-[10px] uppercase tracking-widest text-[#C5A059] font-semibold">
              En vivo • Supabase
            </p>
            <h1 className="text-2xl sm:text-3xl font-serif font-semibold">
              Control de Reservaciones
            </h1>
          </div>
          <button
            onClick={() => supabase.auth.signOut()}
            className="px-4 py-2 bg-[#1A1512] border border-white/15 rounded-lg text-xs text-[#C2B9AC] cursor-pointer"
          >
            Cerrar sesión
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="bg-[#1A1512] border border-[#C5A059]/15 rounded-xl p-4">
            <p className="text-[11px] uppercase text-[#C2B9AC]">Total</p>
            <p className="text-3xl font-serif font-bold">{reservations.length}</p>
          </div>
          <div className="bg-[#1A1512] border border-amber-400/25 rounded-xl p-4">
            <p className="text-[11px] uppercase text-amber-300">Pendientes</p>
            <p className="text-3xl font-serif font-bold text-amber-300">{pending}</p>
          </div>
          <div className="bg-[#1A1512] border border-emerald-400/25 rounded-xl p-4">
            <p className="text-[11px] uppercase text-emerald-300">Confirmadas</p>
            <p className="text-3xl font-serif font-bold text-emerald-300">{confirmed}</p>
          </div>
        </div>

        <div className="space-y-3">
          {reservations.length === 0 ? (
            <div className="bg-[#1A1512] border border-white/10 rounded-xl p-8 text-center text-sm text-[#C2B9AC]">
              Aún no hay reservaciones registradas.
            </div>
          ) : (
            reservations.map((r) => {
              const cleanPhone = r.phone.replace(/\D/g, '');
              const waText = encodeURIComponent(
                `Hola ${r.name}, de El Asadero del Pibe: tu mesa #${r.folio} para ${r.guests} personas (${r.date_text} • ${r.time_text}) esta confirmada.`
              );
              return (
                <div
                  key={r.id}
                  className="bg-[#1A1512] border border-[#C5A059]/20 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-serif font-bold text-[#E2C589]">
                        #{r.folio}
                      </span>
                      <h2 className="text-base font-semibold">
                        {r.name} • {r.guests} personas
                      </h2>
                      <p className="text-xs text-[#C2B9AC]">
                        {r.date_text} • {r.time_text} • Tel: {r.phone}
                      </p>
                      {r.notes && (
                        <p className="text-xs text-[#C5A059] mt-1">Nota: {r.notes}</p>
                      )}
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] uppercase font-semibold border ${statusStyles[r.status]}`}
                    >
                      {r.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-white/5">
                    <button
                      onClick={() => updateStatus(r.id, 'confirmada')}
                      className="px-3 py-1.5 bg-[#1B4332] rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Confirmar
                    </button>
                    <a
                      href={`https://wa.me/52${cleanPhone}?text=${waText}`}
                      target="_blank"
                      className="px-3 py-1.5 bg-[#0B0A09] border border-[#C5A059]/30 text-[#E2C589] rounded-lg text-xs font-semibold"
                    >
                      Avisar por WhatsApp ↗
                    </a>
                    <button
                      onClick={() => updateStatus(r.id, 'cancelada')}
                      className="px-3 py-1.5 bg-[#0B0A09] border border-white/10 text-red-300 rounded-lg text-xs ml-auto cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </main>
  );
}