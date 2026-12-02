import React, { useState } from 'react';
import {
  Stethoscope,
  Play,
  UserPlus,
  CheckCircle2,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { translateTerm } from '../../i18n/translations';

export const StaffQueueView: React.FC = () => {
  const {
    language,
    t,
    currentUser,
    queue,
    queueState,
    advanceQueueStep,
    updateQueueDelayStatus,
    addWalkInToQueue,
    callQueuePatientToExam,
    removeFromQueue,
    frontDeskHelpRequested,
    dismissFrontDeskHelp,
  } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const [walkInModalOpen, setWalkInModalOpen] = useState(false);
  const [walkInName, setWalkInName] = useState('');
  const [walkInReason, setWalkInReason] = useState('');
  const [walkInRoom, setWalkInRoom] = useState(currentUser.assignedRoom || 'Room 1');
  const [customDelayNote, setCustomDelayNote] = useState(queueState.delayNote || '');

  const activeExamPatient = queue.find((q) => q.status === 'in-exam') || queue[0];

  const handleWalkInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!walkInName.trim()) return;
    addWalkInToQueue({
      patientName: walkInName,
      reasonForVisit: walkInReason || 'Walk-in Triage',
      assignedDoctor: currentUser.name,
      room: walkInRoom,
    });
    setWalkInName('');
    setWalkInReason('');
    setWalkInModalOpen(false);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Front Desk Assistance Banner */}
      {frontDeskHelpRequested && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-rose-900">
                {t.staff.queue.frontDeskBannerTitle}
              </p>
              <p className="text-xs text-rose-700 mt-0.5">
                {t.staff.queue.frontDeskBannerDesc}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissFrontDeskHelp}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg transition shrink-0"
          >
            {t.staff.queue.acknowledgeAlert}
          </button>
        </div>
      )}

      {/* Console Header & Actions */}
      <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{t.staff.queue.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{t.staff.queue.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => setWalkInModalOpen(true)}
              className="flex-1 sm:flex-initial justify-center px-3.5 py-2.5 min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg transition flex items-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>{t.staff.queue.addWalkInBtn}</span>
            </button>
            <button
              type="button"
              onClick={advanceQueueStep}
              disabled={queue.length <= 1}
              className="flex-1 sm:flex-initial justify-center px-4 py-2.5 min-h-[44px] bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold rounded-lg transition flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5 shrink-0" />
              <span>{t.staff.queue.callNextBtn}</span>
            </button>
          </div>
        </div>

        {/* Live Delay & Schedule Broadcast Controls */}
        <div className="pt-4 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-700 mr-1">{tr('Schedule Status:', 'Statut de l’horaire :')}</span>
            {[
              { label: tr('On Time', "À l'heure"), status: 'on-time' as const, mins: 0 },
              { label: tr('+10 min Delay', '+10 min de retard'), status: 'delayed' as const, mins: 10 },
              { label: tr('+15 min Delay', '+15 min de retard'), status: 'delayed' as const, mins: 15 },
              { label: tr('+30 min Delay', '+30 min de retard'), status: 'delayed' as const, mins: 30 },
            ].map((opt) => {
              const active =
                opt.status === 'on-time'
                  ? queueState.scheduleStatus === 'on-time'
                  : queueState.scheduleStatus === 'delayed' && queueState.delayMinutes === opt.mins;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => updateQueueDelayStatus(opt.status, opt.mins, customDelayNote)}
                  className={`px-3 py-1.5 min-h-[38px] rounded-lg text-xs font-bold border transition ${
                    active
                      ? opt.status === 'on-time'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-amber-600 text-white border-amber-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 w-full lg:max-w-md">
            <input
              type="text"
              value={customDelayNote}
              onChange={(e) => setCustomDelayNote(e.target.value)}
              placeholder={tr('Optional delay note shown to waiting patients...', 'Note de retard facultative affichée aux patients...')}
              className="min-w-0 flex-1 min-h-[42px] px-3 py-2 text-sm sm:text-xs rounded-lg border border-slate-300"
            />
            <button
              type="button"
              onClick={() =>
                updateQueueDelayStatus(queueState.scheduleStatus, queueState.delayMinutes, customDelayNote)
              }
              className="min-h-[42px] px-3.5 py-2 rounded-lg bg-slate-800 text-white text-xs font-bold shrink-0"
            >
              {tr('Update Note', 'Mettre à jour')}
            </button>
          </div>
        </div>
      </div>

      {/* Active Exam Room Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <span className="text-xs font-bold uppercase tracking-wider text-blue-700 flex items-center gap-1.5">
            <Stethoscope className="w-4 h-4" />
            <span>{t.staff.queue.activeExamRoom}</span>
          </span>
          {activeExamPatient && (
            <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
              {translateTerm(activeExamPatient.room, language)}
            </span>
          )}
        </div>

        {activeExamPatient ? (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="text-base font-bold text-slate-900">
                  {translateTerm(activeExamPatient.patientName, language)}
                </span>
                {activeExamPatient.bookedForOther && activeExamPatient.bookedByName && (
                  <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-semibold">
                    {tr('Booked by', 'Réservé par')} {activeExamPatient.bookedByName}
                    {activeExamPatient.patientRelationship
                      ? ` (${translateTerm(activeExamPatient.patientRelationship, language)})`
                      : ''}
                  </span>
                )}
                <span className="text-[11px] font-mono text-slate-500 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {activeExamPatient.checkedInTime}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                {translateTerm(activeExamPatient.reasonForVisit, language)}
              </p>
              <p className="text-[11px] text-slate-400">
                {translateTerm(activeExamPatient.assignedDoctor, language)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => removeFromQueue(activeExamPatient.id)}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{t.staff.queue.markComplete}</span>
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-400 py-4">{t.staff.queue.emptyQueue}</p>
        )}
      </div>

      {/* Live Queue Roster Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">{t.staff.queue.queueRosterTitle}</h3>
          <span className="text-xs font-mono font-bold text-slate-500 tabular-nums">
            {queue.length}
          </span>
        </div>

        {queue.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">{t.staff.queue.emptyQueue}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">{t.staff.queue.positionCol}</th>
                  <th className="py-3 px-4">{t.staff.queue.patientCol}</th>
                  <th className="py-3 px-4">{t.staff.queue.reasonCol}</th>
                  <th className="py-3 px-4">{t.staff.queue.waitCol}</th>
                  <th className="py-3 px-4">{t.staff.queue.statusCol}</th>
                  <th className="py-3 px-4 text-right">{t.staff.queue.actionCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {queue.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 transition">
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900 tabular-nums">
                      #{item.position}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-bold text-slate-900">
                        {translateTerm(item.patientName, language)}
                      </p>
                      {item.bookedForOther && item.bookedByName && (
                        <p className="text-[11px] font-semibold text-blue-700">
                          {tr('Booked by', 'Réservé par')} {item.bookedByName}
                          {item.patientRelationship ? ` (${translateTerm(item.patientRelationship, language)})` : ''}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-500">
                        {translateTerm(item.room, language)}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-slate-800">
                        {translateTerm(item.reasonForVisit, language)}
                      </p>
                      <p className="text-[11px] text-slate-400 font-mono">{item.checkedInTime}</p>
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700 font-semibold">
                      {item.estWaitMinutes} {t.common.min}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                          item.status === 'in-exam'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : item.status === 'in-queue'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {translateTerm(item.status, language)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        {item.status !== 'in-exam' && (
                          <button
                            type="button"
                            onClick={() => callQueuePatientToExam(item.id)}
                            className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold rounded-md transition whitespace-nowrap"
                          >
                            {t.staff.queue.moveToExam}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => removeFromQueue(item.id)}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 text-[11px] font-semibold rounded-md border border-slate-200 transition whitespace-nowrap"
                        >
                          {t.staff.queue.markComplete}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Walk-In Modal */}
      {walkInModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900">{t.staff.queue.walkInModalTitle}</h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">{t.staff.queue.walkInModalSub}</p>

            <form onSubmit={handleWalkInSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.staff.queue.walkInNameLabel}
                </label>
                <input
                  type="text"
                  value={walkInName}
                  onChange={(e) => setWalkInName(e.target.value)}
                  placeholder={t.staff.queue.walkInNamePlaceholder}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.staff.queue.walkInReasonLabel}
                </label>
                <input
                  type="text"
                  value={walkInReason}
                  onChange={(e) => setWalkInReason(e.target.value)}
                  placeholder={t.staff.queue.walkInReasonPlaceholder}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.staff.queue.walkInRoomLabel}
                </label>
                <select
                  value={walkInRoom}
                  onChange={(e) => setWalkInRoom(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {t.auth.staffPortal.roomOptions.map((rm) => (
                    <option key={rm} value={rm}>
                      {translateTerm(rm, language)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setWalkInModalOpen(false)}
                  className="flex-1 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition"
                >
                  {t.staff.queue.addToQueueBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
