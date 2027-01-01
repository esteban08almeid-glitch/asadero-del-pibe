'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { menuData, type MenuItem } from '@/data/menu';

const TIME_SLOTS = ['1:30 PM', '2:00 PM', '2:30 PM', '3:00 PM', '3:30 PM', '4:30 PM', '6:00 PM', '7:15 PM'];
const GUEST_OPTIONS = ['2', '3', '4', '6', '8', '10+'];
const ETA_OPTIONS = ['En 15 min', 'En 25 min', 'En 40 min'];

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

// Busca sin importar acentos ni mayúsculas ("salmon" encuentra "Salmón")
function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

// Junta los platillos por subgrupo (Tequila, Ron, Postres...) respetando el orden de la carta
function groupItems(items: MenuItem[]): Array<{ title: string; items: MenuItem[] }> {
  const groups: Array<{ title: string; items: MenuItem[] }> = [];
  for (const item of items) {
    const title = item.group ?? '';
    const existing = groups.find((g) => g.title === title);
    if (existing) existing.items.push(item);
    else groups.push({ title, items: [item] });
  }
  return groups;
}

const OPEN_MIN = 13 * 60; // 1:00 PM
const CLOSE_MIN = 20 * 60; // 8:00 PM

// Fecha y minutos del día según la hora del restaurante (CDMX), no la del celular del cliente
function getRestaurantNow(): { iso: string; tomorrowISO: string; min: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const today = new Date(Date.UTC(get('year'), get('month') - 1, get('day')));
  const tomorrow = new Date(today);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  return {
    iso: today.toISOString().slice(0, 10),
    tomorrowISO: tomorrow.toISOString().slice(0, 10),
    min: get('hour') * 60 + get('minute'),
  };
}

function slotToMinutes(slot: string): number {
  const [time, period] = slot.split(' ');
  const [h, m] = time.split(':').map(Number);
  return ((h % 12) + (period === 'PM' ? 12 : 0)) * 60 + m;
}

function etaToMinutes(eta: string): number {
  return parseInt(eta.replace(/\D/g, ''), 10);
}

function isSlotAvailable(slot: string, dateISO: string, now: { iso: string; min: number }): boolean {
  if (dateISO !== now.iso) return dateISO > now.iso;
  return slotToMinutes(slot) > now.min;
}

function isEtaAvailable(eta: string, min: number): boolean {
  return min >= OPEN_MIN && min + etaToMinutes(eta) < CLOSE_MIN;
}

function formatReadableDate(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} de ${MONTH_NAMES[m - 1]} ${y}`;
}

export default function HomePage() {
  const [activeCategory, setActiveCategory] = useState<string>('pibes');
  const [searchQuery, setSearchQuery] = useState('');
  const [isOpenNow, setIsOpenNow] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [bookingMode, setBookingMode] = useState<'reserve' | 'express'>('reserve');
  const [guests, setGuests] = useState(2);
  const [isCustomGuests, setIsCustomGuests] = useState(false);
  const [customGuests, setCustomGuests] = useState('10');
  const [nowMin, setNowMin] = useState(0);

  const [todayISO, setTodayISO] = useState('');
  const [tomorrowISO, setTomorrowISO] = useState('');
  const [dateISO, setDateISO] = useState('');
  const [viewYear, setViewYear] = useState(2026);
  const [viewMonth, setViewMonth] = useState(0);

  const [selectedTime, setSelectedTime] = useState('2:00 PM');
  const [eta, setEta] = useState('En 15 min');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmedData, setConfirmedData] = useState<{
    folio: string;
    name: string;
    guests: number;
    whenText: string;
    waUrl: string;
  } | null>(null);

  useEffect(() => {
    const now = getRestaurantNow();
    setIsOpenNow(now.min >= OPEN_MIN && now.min < CLOSE_MIN);
    setNowMin(now.min);
    setTodayISO(now.iso);
    setTomorrowISO(now.tomorrowISO);
    setDateISO(now.iso);
    const [y, m] = now.iso.split('-').map(Number);
    setViewYear(y);
    setViewMonth(m - 1);
  }, []);

  const tabsRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const query = normalizeText(searchQuery.trim());
  const menuGroups = query
    ? [
        {
          title: '',
          items: Object.values(menuData)
            .flatMap((c) => c.items)
            .filter((i) => normalizeText(`${i.name} ${i.desc} ${i.group ?? ''}`).includes(query)),
        },
      ]
    : groupItems(menuData[activeCategory].items);
  const noResults = menuGroups.every((g) => g.items.length === 0);

  function selectCategory(key: string, button: HTMLButtonElement) {
    setActiveCategory(key);
    // Centra la pestaña elegida
    const tabs = tabsRef.current;
    if (tabs) {
      tabs.scrollTo({
        left: button.offsetLeft - (tabs.clientWidth - button.offsetWidth) / 2,
        behavior: 'smooth',
      });
    }
    // Si ya se había bajado en la lista, regresa al inicio de la nueva categoría
    const list = listRef.current;
    if (list && tabs && list.getBoundingClientRect().top < tabs.getBoundingClientRect().bottom) {
      list.scrollIntoView({ block: 'start' });
    }
  }

  const calendarDays = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Lunes = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const cells: Array<{ iso: string; day: number; isPast: boolean } | null> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const isPast = todayISO ? iso < todayISO : false;
      cells.push({ iso, day: d, isPast });
    }
    return cells;
  }, [viewYear, viewMonth, todayISO]);

  const canGoPrevMonth = useMemo(() => {
    if (!todayISO) return false;
    const [ty, tm] = todayISO.split('-').map(Number);
    return viewYear > ty || (viewYear === ty && viewMonth > tm - 1);
  }, [viewYear, viewMonth, todayISO]);

  function prevMonth() {
    if (!canGoPrevMonth) return;
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function selectQuickDate(which: 'today' | 'tomorrow') {
    const target = which === 'today' ? todayISO : tomorrowISO;
    if (!target) return;
    selectDate(target);
    const [y, m] = target.split('-').map(Number);
    setViewYear(y);
    setViewMonth(m - 1);
  }

  // Cambia la fecha y, si la hora elegida ya pasó, toma la primera disponible
  function selectDate(iso: string) {
    const now = getRestaurantNow();
    setNowMin(now.min);
    setDateISO(iso);
    if (!isSlotAvailable(selectedTime, iso, now)) {
      const next = TIME_SLOTS.find((s) => isSlotAvailable(s, iso, now));
      if (next) setSelectedTime(next);
    }
  }

  // Actualiza la hora y elige una fecha que todavía tenga horarios
  function refreshAvailability() {
    const now = getRestaurantNow();
    setTodayISO(now.iso);
    setTomorrowISO(now.tomorrowISO);
    setIsOpenNow(now.min >= OPEN_MIN && now.min < CLOSE_MIN);
    const keep = TIME_SLOTS.some((s) => isSlotAvailable(s, dateISO, now));
    const todayHasSlots = TIME_SLOTS.some((s) => isSlotAvailable(s, now.iso, now));
    const target = keep ? dateISO : todayHasSlots ? now.iso : now.tomorrowISO;
    selectDate(target);
    const [y, m] = target.split('-').map(Number);
    setViewYear(y);
    setViewMonth(m - 1);
    if (!isEtaAvailable(eta, now.min)) setEta(ETA_OPTIONS[0]);
  }

  const todayHasSlots = TIME_SLOTS.some((s) => slotToMinutes(s) > nowMin);
  const expressAvailable = ETA_OPTIONS.some((o) => isEtaAvailable(o, nowMin));

  function openModal(mode: 'reserve' | 'express' = 'reserve') {
    refreshAvailability();
    setBookingMode(mode);
    setConfirmedData(null);
    setSubmitError('');
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError('');

    // Revisa otra vez al enviar: la ventana pudo quedarse abierta un buen rato
    const now = getRestaurantNow();
    const stillAvailable =
      bookingMode === 'reserve' ? isSlotAvailable(selectedTime, dateISO, now) : isEtaAvailable(eta, now.min);
    if (!stillAvailable) {
      refreshAvailability();
      if (bookingMode === 'express') setBookingMode('reserve');
      setSubmitError('Ese horario ya no está disponible. Revisa la fecha y la hora, y vuelve a enviar.');
      return;
    }

    setSubmitting(true);

    const folio = `PIBE-${Math.floor(1000 + Math.random() * 9000)}`;
    const date_text = bookingMode === 'reserve' ? formatReadableDate(dateISO) : 'Hoy (Express)';
    const time_text = bookingMode === 'reserve' ? selectedTime : eta;
    const whenText = `${date_text} • ${time_text}`;

    const { error } = await supabase.from('reservations').insert({
      folio,
      name: name.trim(),
      phone: phone.trim(),
      guests,
      mode: bookingMode,
      date_text,
      time_text,
      notes: notes.trim() || null,
      status: 'pendiente',
    });

    setSubmitting(false);

    if (error) {
      setSubmitError('No se pudo registrar la reserva. Intenta de nuevo o llámanos al 55 8926 0643.');
      return;
    }

    const waMsg = `Hola *El Asadero del Pibe*, quiero confirmar disponibilidad para mi reserva (${folio}):\n• Nombre: ${name.trim()}\n• Teléfono: ${phone.trim()}\n• Personas: ${guests}\n• Cuándo: ${whenText}${notes.trim() ? `\n• Nota: ${notes.trim()}` : ''}`;
    const waUrl = `https://wa.me/525589260643?text=${encodeURIComponent(waMsg)}`;

    setConfirmedData({
      folio,
      name: name.trim(),
      guests,
      whenText,
      waUrl,
    });
  }

  return (
    <div className="min-h-screen bg-[#0B0A09] text-[#F6F1E8] font-sans antialiased selection:bg-[#C5A059]/30 selection:text-[#F6F1E8]">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-40 bg-[#0B0A09]/90 backdrop-blur-lg border-b border-[#C5A059]/15">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-3">
          <a href="#inicio" className="flex items-center gap-3 min-w-0">
            <img
              src="/img/logo.jpeg"
              alt="Logo El Asadero del Pibe"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl object-cover border border-[#C5A059]/50 shrink-0 bg-[#F5F0E6] shadow-md"
            />
            <div className="truncate">
              <span className="font-serif text-base sm:text-xl font-bold tracking-wide text-[#F6F1E8] block leading-none">
                El Asadero del Pibe
              </span>
              <span className="text-[9px] sm:text-[10px] uppercase tracking-[0.26em] text-[#C5A059] font-medium block mt-1">
                Parrillada Argentina
              </span>
            </div>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#C2B9AC]">
            <a href="#casa" className="hover:text-[#F6F1E8] transition-colors">La Casa</a>
            <a href="#menu" className="hover:text-[#F6F1E8] transition-colors">La Carta</a>
            <a href="#ubicacion" className="hover:text-[#F6F1E8] transition-colors">Ubicación</a>
            <button
              type="button"
              onClick={() => openModal('reserve')}
              className="px-5 py-2.5 bg-[#1B4332] hover:bg-[#245741] active:scale-[0.98] text-[#F6F1E8] text-xs uppercase tracking-wider font-semibold rounded-lg border border-[#C5A059]/40 transition cursor-pointer shadow-md"
            >
              Reservar Mesa
            </button>
          </nav>

          <button
            type="button"
            onClick={() => openModal('reserve')}
            className="md:hidden px-4 py-2 bg-[#1B4332] active:scale-95 text-[#F6F1E8] text-[11px] uppercase tracking-wider font-semibold rounded-lg border border-[#C5A059]/40 transition shadow-sm"
          >
            Reservar
          </button>
        </div>
      </header>

      {/* Hero */}
      <section
        id="inicio"
        className="pt-24 pb-14 sm:pt-36 sm:pb-24 px-4 sm:px-6 lg:px-8 border-b border-[#C5A059]/15"
        style={{
          backgroundImage:
            'radial-gradient(ellipse at 65% 30%, rgba(27, 67, 50, 0.22), transparent 60%), linear-gradient(to bottom, rgba(11, 10, 9, 0.78) 0%, rgba(11, 10, 9, 0.92) 68%, rgba(11, 10, 9, 1) 100%), url("https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1920&q=85")',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="max-w-5xl mx-auto grid lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-7 text-center lg:text-left">
            <div className="inline-flex flex-wrap items-center justify-center lg:justify-start gap-2 text-[10px] sm:text-[11px] uppercase tracking-[0.22em] text-[#C5A059] font-medium mb-4 bg-[#0B0A09]/55 border border-[#C5A059]/25 px-3.5 py-1.5 rounded-full backdrop-blur-sm">
              <span>Est. 1996</span>
              <span className="w-1 h-1 rounded-full bg-[#C5A059]/60" />
              <span>Sin sucursales</span>
              <span className="w-1 h-1 rounded-full bg-[#C5A059]/60" />
              <span className="inline-flex items-center gap-1.5 text-[#F6F1E8]/95">
                <span className={`w-1.5 h-1.5 rounded-full ${isOpenNow ? 'bg-emerald-400 animate-pulse' : 'bg-[#C5A059]'}`} />
                {isOpenNow ? 'Abierto ahora' : 'Abre 1:00 PM'}
              </span>
            </div>

            <h1 className="font-serif text-[2.45rem] sm:text-6xl font-semibold text-[#F6F1E8] tracking-tight leading-[1.06]">
              Sabor, atención <br className="hidden sm:block" />
              <span className="italic font-normal text-[#E2C589]">y buen corte al carbón.</span>
            </h1>

            <p className="mt-4 sm:mt-6 text-[#C2B9AC] text-sm sm:text-base leading-relaxed max-w-lg mx-auto lg:mx-0">
              Tres décadas honrando la parrilla argentina clásica en la Ciudad de México. Cortes{' '}
              <span className="text-[#F6F1E8] font-medium">Certified Angus Beef®</span>, empanadas recién horneadas y mesa familiar.
            </p>

            <div className="mt-7 sm:mt-9 grid grid-cols-2 sm:flex gap-3 justify-center lg:justify-start">
              <button
                type="button"
                onClick={() => openModal('reserve')}
                className="px-5 sm:px-7 py-3.5 bg-[#1B4332] hover:bg-[#245741] active:scale-[0.98] text-[#F6F1E8] text-xs sm:text-sm uppercase tracking-wider font-semibold rounded-xl border border-[#C5A059]/45 shadow-lg transition cursor-pointer"
              >
                Reservar Mesa
              </button>
              <a
                href="#menu"
                className="px-5 sm:px-7 py-3.5 bg-[#1A1512]/90 hover:bg-[#251D17] active:scale-[0.98] text-[#F6F1E8] text-xs sm:text-sm uppercase tracking-wider font-semibold rounded-xl border border-[#C5A059]/30 text-center transition"
              >
                Ver Carta
              </a>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-[#C5A059]/30 p-2 bg-[#1A1512]/75 backdrop-blur-md shadow-2xl max-w-sm mx-auto">
              <div className="rounded-xl border border-[#C5A059]/15 px-6 py-7 flex flex-col items-center text-center">
                <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-[#C5A059]">Calidad Certificada</p>
                <p className="font-serif text-2xl font-semibold text-[#F6F1E8] mt-2">
                  Certified Angus Beef<sup className="text-xs text-[#C5A059]">®</sup>
                </p>
                <p className="font-serif italic text-[#E2C589] text-sm mt-1">Única ubicación desde 1996</p>
                <div className="w-full border-t border-[#C5A059]/20 mt-5 pt-4 flex items-center justify-between text-xs text-[#C2B9AC]">
                  <span>Lun – Dom • 1:00 a 8:00 PM</span>
                  <a href="tel:5589260643" className="text-[#E2C589] font-semibold hover:text-[#F6F1E8]">
                    55 8926 0643
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* La Casa */}
      <section id="casa" className="py-14 sm:py-20 px-4 sm:px-6 lg:px-8 border-b border-[#C5A059]/15 bg-[#12100E]">
        <div className="max-w-5xl mx-auto grid md:grid-cols-12 gap-8 items-center">
          <div className="md:col-span-5">
            <div className="rounded-2xl overflow-hidden border border-[#C5A059]/25 p-1.5 bg-[#1A1512] shadow-xl relative">
              <img
                src="/img/dish_ribeye.webp"
                alt="Corte al carbón"
                className="w-full h-60 sm:h-72 object-cover rounded-xl"
              />
              <div className="absolute bottom-3.5 left-3.5 bg-black/75 backdrop-blur-sm px-3 py-1.5 rounded-lg border border-[#C5A059]/35 text-[11px] font-semibold text-[#F6F1E8]">
                Nuestra Parrilla al Carbón
              </div>
            </div>
          </div>
          <div className="md:col-span-7 space-y-5">
            <div>
              <span className="text-[11px] uppercase tracking-[0.26em] text-[#C5A059] font-semibold">La Casa</span>
              <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#F6F1E8] mt-1">La esquina de siempre</h2>
            </div>
            <p className="text-[#C2B9AC] text-sm sm:text-base leading-relaxed">
              Desde 1996 mantenemos intacto el oficio del asador clásico: fuego de carbón natural, cortes seleccionados de origen y una mesa sin prisas.
            </p>
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5 pt-3 border-t border-[#C5A059]/15">
              <div className="bg-[#1A1512]/80 border border-[#C5A059]/20 rounded-xl p-3 sm:p-4 text-center">
                <p className="font-serif text-xl sm:text-2xl font-bold text-[#E2C589]">1996</p>
                <p className="text-[9px] sm:text-[11px] uppercase tracking-wider text-[#C2B9AC] mt-1">Tradición</p>
              </div>
              <div className="bg-[#1A1512]/80 border border-[#C5A059]/20 rounded-xl p-3 sm:p-4 text-center">
                <p className="font-serif text-xl sm:text-2xl font-bold text-[#E2C589]">CAB®</p>
                <p className="text-[9px] sm:text-[11px] uppercase tracking-wider text-[#C2B9AC] mt-1">Al Carbón</p>
              </div>
              <div className="bg-[#1A1512]/80 border border-[#C5A059]/20 rounded-xl p-3 sm:p-4 text-center">
                <p className="font-serif text-xl sm:text-2xl font-bold text-[#E2C589]">1</p>
                <p className="text-[9px] sm:text-[11px] uppercase tracking-wider text-[#C2B9AC] mt-1">Sola Sede</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* La Carta */}
      <section id="menu" className="py-14 sm:py-20 px-4 sm:px-6 lg:px-8 border-b border-[#C5A059]/15 bg-[#0B0A09]">
        <div className="max-w-5xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <span className="text-[11px] uppercase tracking-[0.26em] text-[#C5A059] font-semibold">Gastronomía</span>
              <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#F6F1E8] mt-1">La Carta</h2>
            </div>
            <div className="relative w-full sm:w-72">
              <input
                type="text"
                aria-label="Buscar en la carta"
                placeholder="Buscar corte, entrada o vino..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-[#1A1512] border border-[#C5A059]/25 rounded-xl pl-4 pr-12 py-3 text-base sm:text-sm text-[#F6F1E8] placeholder-[#C2B9AC]/50 focus:outline-none focus:border-[#C5A059] transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Borrar búsqueda"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-0 top-0 h-full w-12 flex items-center justify-center text-[#C2B9AC] hover:text-[#F6F1E8] cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Categorías: se quedan fijas debajo del encabezado al bajar */}
          {!query && (
            <div className="sticky top-16 sm:top-20 z-20 -mx-4 sm:mx-0 bg-[#0B0A09]/95 backdrop-blur-lg border-b border-[#C5A059]/15">
              <div
                ref={tabsRef}
                className="relative flex overflow-x-auto gap-2 px-4 sm:px-0 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {Object.entries(menuData).map(([key, cat]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={activeCategory === key}
                    onClick={(e) => selectCategory(key, e.currentTarget)}
                    className={`min-h-11 px-4 rounded-full text-[13px] sm:text-xs whitespace-nowrap shrink-0 border transition cursor-pointer ${
                      activeCategory === key
                        ? 'bg-[#1B4332] text-[#F6F1E8] font-semibold border-[#C5A059]/45 shadow-md'
                        : 'bg-[#1A1512] text-[#C2B9AC] font-medium border-white/10 hover:border-[#C5A059]/30'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
              <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#0B0A09] to-transparent sm:hidden" />
            </div>
          )}

          <div ref={listRef} className="pt-5 scroll-mt-32 sm:scroll-mt-36">
            {!query && (
              <p className="mb-5 border-l-2 border-[#C5A059] pl-3.5 text-[13px] sm:text-sm leading-relaxed text-[#C2B9AC]">
                {menuData[activeCategory].banner}
              </p>
            )}

            {noResults && (
              <p className="py-10 text-center text-sm text-[#C2B9AC]">
                No encontramos “{searchQuery.trim()}” en la carta.
              </p>
            )}

            {menuGroups.map((group) => (
              <div key={group.title || 'todos'} className="mb-7 last:mb-0">
                {group.title && (
                  <h3 className="mb-1 md:mb-3 flex items-center gap-3 font-serif italic text-lg text-[#E2C589]">
                    {group.title}
                    <span className="h-px flex-1 bg-[#C5A059]/25" />
                  </h3>
                )}

                {/* Celular: lista tipo carta, con las fotos grandes primero. Computadora: tarjetas. */}
                <div className="flex flex-col md:grid md:grid-cols-2 md:gap-4">
                  {group.items.map((item) => (
                    <article
                      key={item.name}
                      className={`md:flex md:items-center md:gap-4 md:rounded-2xl md:border md:border-[#C5A059]/15 md:bg-[#1A1512]/70 md:p-4 md:hover:border-[#C5A059]/35 md:hover:bg-[#1A1512] md:transition ${
                        item.img
                          ? 'order-first md:order-none mb-3 md:mb-0 overflow-hidden rounded-2xl border border-[#C5A059]/25 bg-[#1A1512]'
                          : 'border-b border-[#C5A059]/12 py-3.5'
                      }`}
                    >
                      {item.img && (
                        <img
                          src={item.img}
                          alt={item.name}
                          loading="lazy"
                          decoding="async"
                          className="w-full aspect-[16/10] object-cover bg-[#12100E] md:w-24 md:h-24 md:aspect-auto md:shrink-0 md:rounded-xl md:border md:border-[#C5A059]/25"
                        />
                      )}
                      <div className={`flex-1 min-w-0 ${item.img ? 'px-4 py-3.5 md:p-0' : ''}`}>
                        <div className="flex items-baseline gap-2">
                          <h4 className="font-serif font-semibold text-base sm:text-lg leading-snug text-[#F6F1E8]">
                            {item.name}
                            {item.cab && (
                              <span className="ml-1.5 inline-block align-middle text-[8px] uppercase px-1.5 py-0.5 rounded bg-[#C5A059]/15 text-[#E2C589] border border-[#C5A059]/35 font-sans font-bold">
                                CAB®
                              </span>
                            )}
                          </h4>
                          <span aria-hidden="true" className="flex-1 min-w-4 border-b border-dotted border-[#C5A059]/35 md:border-transparent" />
                          <span className="shrink-0 font-serif text-base font-bold tabular-nums text-[#E2C589]">{item.price}</span>
                        </div>
                        {query && item.group && (
                          <p className="mt-0.5 text-[11px] text-[#C5A059]">{item.group}</p>
                        )}
                        {item.desc && (
                          <p className="mt-1 pr-6 md:pr-0 text-[13px] md:text-xs leading-relaxed text-[#C2B9AC]">{item.desc}</p>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Ubicación */}
      <section id="ubicacion" className="py-14 sm:py-20 px-4 sm:px-6 lg:px-8 bg-[#12100E]">
        <div className="max-w-5xl mx-auto grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-5">
            <div>
              <span className="text-[11px] uppercase tracking-[0.26em] text-[#C5A059] font-semibold">Ubicación</span>
              <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#F6F1E8] mt-1">Te esperamos</h2>
              <p className="font-serif italic text-[#E2C589] text-sm mt-1">Única ubicación — no tenemos sucursales.</p>
            </div>
            <p className="text-[#F6F1E8] text-sm sm:text-base leading-relaxed">
              Av. Ejército Nacional 149, Verónica Anzúres, Miguel Hidalgo, 11300 CDMX
            </p>
            <p className="text-[#C2B9AC] text-sm">
              Lunes a Domingo: 1:00 PM – 8:00 PM <br className="sm:hidden" />
              <span className="hidden sm:inline">• </span>
              Tel: <a href="tel:5589260643" className="text-[#F6F1E8] font-semibold hover:text-[#E2C589]">55 8926 0643</a>
            </p>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => openModal('reserve')}
                className="flex-1 py-3.5 bg-[#1B4332] hover:bg-[#245741] active:scale-[0.98] text-[#F6F1E8] text-xs uppercase tracking-wider font-semibold rounded-xl border border-[#C5A059]/40 transition cursor-pointer shadow-md"
              >
                Reservar Mesa
              </button>
              <a
                href="tel:5589260643"
                className="flex-1 py-3.5 bg-[#1A1512] hover:bg-[#251D17] active:scale-[0.98] text-[#F6F1E8] text-xs uppercase tracking-wider font-semibold rounded-xl border border-white/15 text-center transition"
              >
                Llamar
              </a>
            </div>
          </div>
          <div className="lg:col-span-7 min-h-[260px] rounded-2xl overflow-hidden border border-[#C5A059]/25 p-1 bg-[#1A1512] shadow-xl">
            <iframe
              title="Mapa El Asadero del Pibe"
              src="https://www.google.com/maps?q=Av.+Ej%C3%A9rcito+Nacional+149,+Ver%C3%B3nica+Anz%C3%BAres,+11300+Ciudad+de+M%C3%A9xico,+CDMX&output=embed"
              className="w-full h-full min-h-[260px] rounded-xl border-0 opacity-90"
              loading="lazy"
            />
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#0B0A09] border-t border-[#C5A059]/15 pt-8 pb-28 md:py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#C2B9AC] text-center">
          <div className="flex items-center gap-2.5">
            <img
              src="/img/logo.jpeg"
              alt="Logo El Asadero del Pibe"
              className="w-7 h-7 rounded-md object-cover border border-[#C5A059]/35"
            />
            <span>
              <strong className="font-serif text-sm text-[#F6F1E8]">El Asadero del Pibe</strong> • Desde 1996 •{' '}
              <span className="text-[#E2C589]">No tenemos sucursales</span>
            </span>
          </div>
          <Link href="/admin" className="text-[#C5A059]/80 hover:text-[#E2C589] underline underline-offset-4">
            Acceso Encargados
          </Link>
        </div>
      </footer>

      {/* Barra inferior fija para celular */}
      <div className="fixed bottom-0 left-0 right-0 z-30 md:hidden bg-[#0B0A09]/92 backdrop-blur-xl border-t border-[#C5A059]/25 px-3 pt-2.5 pb-[calc(0.65rem+env(safe-area-inset-bottom))]">
        <div className="grid grid-cols-3 gap-2 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => openModal('reserve')}
            className="py-3 rounded-xl bg-[#1B4332] active:scale-95 text-[#F6F1E8] border border-[#C5A059]/45 text-xs font-semibold tracking-wide shadow-md transition"
          >
            Reservar
          </button>
          <a
            href="tel:5589260643"
            className="py-3 rounded-xl bg-[#1A1512] active:scale-95 border border-white/15 text-[#F6F1E8] text-xs font-semibold text-center transition"
          >
            Llamar
          </a>
          <a
            href="https://maps.google.com/?q=Av.+Ej%C3%A9rcito+Nacional+149,+Ver%C3%B3nica+Anz%C3%BAres,+11300+CDMX"
            target="_blank"
            rel="noopener noreferrer"
            className="py-3 rounded-xl bg-[#1A1512] active:scale-95 border border-white/15 text-[#F6F1E8] text-xs font-semibold text-center transition"
          >
            Cómo llegar
          </a>
        </div>
      </div>

      {/* Modal de Reservas */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
          <div onClick={() => setModalOpen(false)} className="fixed inset-0 bg-black/85 backdrop-blur-sm" />
          <div className="relative z-10 w-full sm:max-w-lg bg-[#151210] border-t sm:border border-[#C5A059]/35 rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden">
            {/* Manija visual móvil */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-1 bg-[#110F0D]">
              <div className="w-10 h-1 rounded-full bg-[#C5A059]/35" />
            </div>

            <div className="px-5 py-3.5 sm:py-4 border-b border-[#C5A059]/15 bg-[#110F0D] flex items-start justify-between">
              <div>
                <span className="text-[10px] uppercase tracking-[0.26em] text-[#C5A059] font-semibold">Solicitud de Mesa</span>
                <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[#F6F1E8] mt-0.5">Reservar en El Pibe</h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 text-[#C2B9AC] hover:text-[#F6F1E8] flex items-center justify-center cursor-pointer transition"
              >
                ✕
              </button>
            </div>

            <div className="overflow-y-auto p-4 sm:p-5 space-y-4">
              {!confirmedData ? (
                <form onSubmit={handleSubmit} className="space-y-4">
                  {/* Modo */}
                  <div className="grid grid-cols-2 gap-1.5 bg-[#0B0A09] p-1 rounded-xl border border-[#C5A059]/20">
                    <button
                      type="button"
                      onClick={() => setBookingMode('reserve')}
                      className={`py-2.5 rounded-lg text-xs transition cursor-pointer ${
                        bookingMode === 'reserve'
                          ? 'bg-[#1B4332] text-[#F6F1E8] font-semibold border border-[#C5A059]/40 shadow-sm'
                          : 'text-[#C2B9AC] hover:text-[#F6F1E8]'
                      }`}
                    >
                      Programar Mesa
                    </button>
                    <button
                      type="button"
                      disabled={!expressAvailable}
                      onClick={() => setBookingMode('express')}
                      className={`py-2.5 rounded-lg text-xs transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                        bookingMode === 'express'
                          ? 'bg-[#1B4332] text-[#F6F1E8] font-semibold border border-[#C5A059]/40 shadow-sm'
                          : 'text-[#C2B9AC] hover:text-[#F6F1E8]'
                      }`}
                    >
                      Voy en camino (Hoy)
                    </button>
                  </div>

                  {/* Comensales */}
                  <div>
                    <div className="flex justify-between mb-1.5">
                      <label className="text-[11px] uppercase tracking-wider text-[#C2B9AC] font-semibold">Comensales</label>
                      <span className="text-xs font-semibold text-[#E2C589]">{guests} personas</span>
                    </div>
                    <div className="grid grid-cols-6 gap-1.5">
                      {GUEST_OPTIONS.map((opt) => {
                        const selected = opt === '10+' ? isCustomGuests : !isCustomGuests && String(guests) === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => {
                              if (opt === '10+') {
                                setIsCustomGuests(true);
                                setCustomGuests('10');
                                setGuests(10);
                              } else {
                                setIsCustomGuests(false);
                                setGuests(parseInt(opt, 10));
                              }
                            }}
                            className={`py-2.5 rounded-xl text-sm transition cursor-pointer border ${
                              selected
                                ? 'bg-[#1B4332] text-[#F6F1E8] font-semibold border-[#C5A059]/45 shadow-sm'
                                : 'bg-[#0B0A09] text-[#C2B9AC] border-white/10 hover:border-[#C5A059]/30'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {isCustomGuests && (
                      <input
                        type="number"
                        required
                        min={10}
                        max={60}
                        value={customGuests}
                        onChange={(e) => {
                          setCustomGuests(e.target.value);
                          setGuests(parseInt(e.target.value, 10) || 0);
                        }}
                        className="mt-2 w-full bg-[#0B0A09] border border-[#C5A059]/25 rounded-xl px-3 py-2.5 text-sm text-[#F6F1E8] focus:outline-none focus:border-[#C5A059]"
                      />
                    )}
                  </div>

                  {bookingMode === 'reserve' ? (
                    <div className="space-y-3">
                      {/* Accesos rápidos Hoy / Mañana */}
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] uppercase tracking-wider text-[#C2B9AC] font-semibold">Fecha</label>
                        <span className="text-xs font-semibold text-[#E2C589]">{formatReadableDate(dateISO)}</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={!todayHasSlots}
                          onClick={() => selectQuickDate('today')}
                          className={`py-2.5 rounded-xl text-xs transition cursor-pointer border disabled:opacity-35 disabled:cursor-not-allowed ${
                            dateISO === todayISO
                              ? 'bg-[#1B4332] text-[#F6F1E8] font-semibold border-[#C5A059]/45 shadow-sm'
                              : 'bg-[#0B0A09] text-[#C2B9AC] border-white/10 hover:border-[#C5A059]/30'
                          }`}
                        >
                          Hoy
                        </button>
                        <button
                          type="button"
                          onClick={() => selectQuickDate('tomorrow')}
                          className={`py-2.5 rounded-xl text-xs transition cursor-pointer border ${
                            dateISO === tomorrowISO
                              ? 'bg-[#1B4332] text-[#F6F1E8] font-semibold border-[#C5A059]/45 shadow-sm'
                              : 'bg-[#0B0A09] text-[#C2B9AC] border-white/10 hover:border-[#C5A059]/30'
                          }`}
                        >
                          Mañana
                        </button>
                      </div>

                      {/* Calendario completo por meses */}
                      <div className="bg-[#0B0A09] border border-[#C5A059]/25 rounded-2xl p-3">
                        <div className="flex items-center justify-between mb-3 px-1">
                          <button
                            type="button"
                            onClick={prevMonth}
                            disabled={!canGoPrevMonth}
                            className="w-8 h-8 rounded-lg bg-[#1A1512] border border-white/10 text-[#F6F1E8] disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center hover:border-[#C5A059]/40 transition cursor-pointer"
                            aria-label="Mes anterior"
                          >
                            ‹
                          </button>
                          <span className="font-serif text-sm sm:text-base font-semibold text-[#F6F1E8]">
                            {MONTH_NAMES[viewMonth]} {viewYear}
                          </span>
                          <button
                            type="button"
                            onClick={nextMonth}
                            className="w-8 h-8 rounded-lg bg-[#1A1512] border border-white/10 text-[#F6F1E8] flex items-center justify-center hover:border-[#C5A059]/40 transition cursor-pointer"
                            aria-label="Mes siguiente"
                          >
                            ›
                          </button>
                        </div>

                        <div className="grid grid-cols-7 gap-1 mb-1">
                          {WEEKDAYS.map((wd, idx) => (
                            <div key={idx} className="text-center text-[10px] font-semibold text-[#C5A059]/80 py-1">
                              {wd}
                            </div>
                          ))}
                        </div>

                        <div className="grid grid-cols-7 gap-1">
                          {calendarDays.map((cell, idx) => {
                            if (!cell) return <div key={`empty-${idx}`} />;
                            const isSelected = cell.iso === dateISO;
                            const isToday = cell.iso === todayISO;
                            const isDisabled = cell.isPast || (isToday && !todayHasSlots);
                            return (
                              <button
                                key={cell.iso}
                                type="button"
                                disabled={isDisabled}
                                onClick={() => selectDate(cell.iso)}
                                className={`h-9 rounded-lg text-xs transition flex items-center justify-center ${
                                  isDisabled
                                    ? 'text-[#C2B9AC]/20 cursor-not-allowed'
                                    : isSelected
                                      ? 'bg-[#1B4332] text-[#F6F1E8] font-bold border border-[#C5A059]/70 shadow-sm cursor-pointer'
                                      : isToday
                                        ? 'bg-[#1A1512] text-[#E2C589] font-semibold border border-[#C5A059]/40 cursor-pointer'
                                        : 'text-[#F6F1E8]/85 hover:bg-[#1A1512] cursor-pointer'
                                }`}
                              >
                                {cell.day}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Horarios */}
                      <div>
                        <label className="text-[11px] uppercase tracking-wider text-[#C2B9AC] font-semibold block mb-1.5">
                          Horario
                        </label>
                        <div className="grid grid-cols-4 gap-1.5">
                          {TIME_SLOTS.map((slot) => (
                            <button
                              key={slot}
                              type="button"
                              disabled={dateISO === todayISO && slotToMinutes(slot) <= nowMin}
                              onClick={() => setSelectedTime(slot)}
                              className={`disabled:opacity-35 disabled:cursor-not-allowed py-2.5 rounded-xl text-[11px] sm:text-xs transition cursor-pointer border ${
                                selectedTime === slot
                                  ? 'bg-[#1B4332] text-[#F6F1E8] font-semibold border-[#C5A059]/45 shadow-sm'
                                  : 'bg-[#0B0A09] text-[#C2B9AC] border-white/10 hover:border-[#C5A059]/30'
                              }`}
                            >
                              {slot}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="text-[11px] uppercase tracking-wider text-[#C2B9AC] font-semibold block mb-1.5">
                        ¿En cuánto tiempo llegas?
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {ETA_OPTIONS.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            disabled={!isEtaAvailable(opt, nowMin)}
                            onClick={() => setEta(opt)}
                            className={`disabled:opacity-35 disabled:cursor-not-allowed py-3 rounded-xl text-xs transition cursor-pointer border ${
                              eta === opt
                                ? 'bg-[#1B4332] text-[#F6F1E8] font-semibold border-[#C5A059]/45 shadow-sm'
                                : 'bg-[#0B0A09] text-[#C2B9AC] border-white/10 hover:border-[#C5A059]/30'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Datos */}
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      required
                      placeholder="A nombre de (Ej. Carlos Mendoza)"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full bg-[#0B0A09] border border-[#C5A059]/25 rounded-xl px-3.5 py-3 text-sm text-[#F6F1E8] placeholder-[#C2B9AC]/45 focus:outline-none focus:border-[#C5A059]"
                    />
                    <input
                      type="tel"
                      required
                      placeholder="WhatsApp / Teléfono"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full bg-[#0B0A09] border border-[#C5A059]/25 rounded-xl px-3.5 py-3 text-sm text-[#F6F1E8] placeholder-[#C2B9AC]/45 focus:outline-none focus:border-[#C5A059]"
                    />
                  </div>

                  <input
                    type="text"
                    placeholder="Ocasión o detalle opcional (ej. cumpleaños, silla bebé)"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full bg-[#0B0A09] border border-white/10 rounded-xl px-3.5 py-3 text-sm text-[#F6F1E8] placeholder-[#C2B9AC]/45 focus:outline-none focus:border-[#C5A059]"
                  />

                  {submitError && <p className="text-xs text-red-400">{submitError}</p>}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3.5 bg-[#1B4332] hover:bg-[#245741] active:scale-[0.99] disabled:opacity-60 text-[#F6F1E8] text-xs uppercase tracking-wider font-semibold rounded-xl border border-[#C5A059]/45 shadow-lg transition cursor-pointer"
                  >
                    {submitting ? 'Guardando solicitud...' : 'Registrar y Confirmar por WhatsApp'}
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="bg-[#0B0A09] border border-[#C5A059]/35 rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-[#C5A059]/15 pb-2.5">
                      <div>
                        <span className="text-[10px] uppercase tracking-widest text-[#C5A059] font-semibold">Folio Registrado</span>
                        <p className="font-serif text-xl font-bold text-[#F6F1E8]">#{confirmedData.folio}</p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 text-[11px] font-semibold">
                        Pendiente
                      </span>
                    </div>
                    <p className="text-xs text-[#C2B9AC]">
                      <strong className="text-[#F6F1E8]">{confirmedData.name}</strong> • {confirmedData.guests} personas • {confirmedData.whenText}
                    </p>
                    <p className="text-[11px] text-[#74A18A]">✓ Guardada en el sistema de El Asadero del Pibe.</p>
                  </div>

                  <a
                    href={confirmedData.waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 w-full py-3.5 bg-[#1B4332] hover:bg-[#245741] text-[#F6F1E8] text-xs uppercase tracking-wider font-semibold rounded-xl border border-[#C5A059]/45 shadow-lg transition"
                  >
                    <span>Enviar por WhatsApp al Asadero</span> <span>↗</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}