/** Account-wide budget progress, creation, editing and removal. */

import { useEffect, useRef, useState } from 'react';

import {
  PULSE_BUDGET_MAX_NANO_USD,
  PULSE_BUDGET_MIN_NANO_USD,
} from '../shared/pulse-contract.js';
import { nanoToUsdString } from '../shared/money.js';
import { PencilIcon, PlusIcon, TrashIcon } from './DashboardIcons.jsx';
import {
  budgetPeriodLabelKey,
  budgetProgressWidth,
  defaultBudgetName,
  formatBudgetPercent,
  parseBudgetAmount,
} from './dashboardData.js';
import { formatUsd } from './format.js';
import { PulseMark } from './PulseMark.jsx';

function amountForInput(nanoUsd) {
  const text = nanoToUsdString(nanoUsd);
  return text.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

export function DashboardBudgets({ budgets, lang, t, dataClient, onChanged }) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [period, setPeriod] = useState('month');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState(null);
  const nameRef = useRef(null);

  useEffect(() => {
    if (!formOpen) return undefined;
    const timer = setTimeout(() => nameRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [formOpen]);

  function resetForm() {
    setFormOpen(false);
    setEditing(null);
    setName('');
    setAmount('');
    setPeriod('month');
    setError(null);
  }

  function openCreate() {
    setEditing(null);
    setName('');
    setAmount('');
    setPeriod('month');
    setError(null);
    setFormOpen(true);
  }

  function openEdit(budget) {
    setEditing(budget);
    setName(budget.name);
    setAmount(amountForInput(budget.limitNanoUsd));
    setPeriod(budget.period);
    setError(null);
    setFormOpen(true);
  }

  function cancelForm() {
    if (saving) return;
    resetForm();
  }

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    setError(null);
    const limitNanoUsd = parseBudgetAmount(amount);
    if (limitNanoUsd === null
      || limitNanoUsd < PULSE_BUDGET_MIN_NANO_USD
      || limitNanoUsd > PULSE_BUDGET_MAX_NANO_USD) {
      setError(t('dashboard.budget.invalidAmount'));
      return;
    }
    const trimmed = name.trim();
    const finalName = trimmed.length > 0 ? trimmed : defaultBudgetName(t, period);
    const request = { name: finalName, limitNanoUsd, period };
    if (editing) request.id = editing.id;
    setSaving(true);
    try {
      await dataClient.setBudget(request);
      resetForm();
      await onChanged?.();
    } catch {
      setError(t('dashboard.budget.error'));
    } finally {
      setSaving(false);
    }
  }

  async function remove(budget) {
    if (deletingId !== null || saving) return;
    setError(null);
    setDeletingId(budget.id);
    try {
      await dataClient.removeBudget({ id: budget.id });
      if (editing && editing.id === budget.id) resetForm();
      await onChanged?.();
    } catch {
      setError(t('dashboard.budget.deleteError'));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="dsp-dash-card dsp-dash-budgets" aria-label={t('dashboard.budgets')}>
      <div className="dsp-dash-card-head">
        <div className="dsp-dash-card-heading">
          <span className="dsp-dash-card-kicker">{t('dashboard.budgets')}</span>
          <span className="dsp-dash-card-meta">{t('dashboard.budget.note')}</span>
        </div>
        {!formOpen && (
          <button
            type="button"
            className="dsp-dash-add-btn"
            onClick={openCreate}
            aria-label={t('dashboard.budget.add')}
          >
            <PlusIcon size={14} />
            <span>{t('dashboard.budget.add')}</span>
          </button>
        )}
      </div>

      {error && <p className="dsp-dash-error" role="alert">{error}</p>}

      {budgets.length === 0 && !formOpen && (
        <div className="dsp-budget-empty">
          <span className="dsp-budget-empty-mark" aria-hidden="true"><PulseMark size={24} /></span>
          <div>
            <strong>{t('dashboard.budget.empty')}</strong>
            <span>{t('dashboard.budget.emptyHint')}</span>
          </div>
        </div>
      )}

      {budgets.length > 0 && (
        <div className="dsp-budget-list">
          {budgets.map((budget) => {
            const width = budgetProgressWidth(budget.ratio);
            const percent = formatBudgetPercent(budget.ratio, lang);
            const spent = t('dashboard.budget.spent', {
              spent: formatUsd(budget.spentNanoUsd, lang),
              limit: formatUsd(budget.limitNanoUsd, lang),
            });
            const foot = budget.state === 'over'
              ? t('dashboard.budget.over', { amount: formatUsd(budget.overNanoUsd, lang) })
              : t('dashboard.budget.remaining', { amount: formatUsd(budget.remainingNanoUsd, lang) });
            const busy = deletingId === budget.id;
            return (
              <div className="dsp-budget" key={budget.id} data-state={budget.state}>
                <div className="dsp-budget-head">
                  <div className="dsp-budget-title">
                    <span className="dsp-budget-name">{budget.name}</span>
                    <span className="dsp-budget-period">{t(budgetPeriodLabelKey(budget.period))}</span>
                  </div>
                  <div className="dsp-budget-actions">
                    <button
                      type="button"
                      className="dsp-icon-btn"
                      onClick={() => openEdit(budget)}
                      disabled={saving || deletingId !== null}
                      title={t('dashboard.budget.edit')}
                      aria-label={`${t('dashboard.budget.edit')}: ${budget.name}`}
                    >
                      <PencilIcon size={14} />
                    </button>
                    <button
                      type="button"
                      className="dsp-icon-btn"
                      onClick={() => remove(budget)}
                      disabled={saving || deletingId !== null}
                      title={t('dashboard.budget.delete')}
                      aria-label={`${t('dashboard.budget.delete')}: ${budget.name}`}
                    >
                      <TrashIcon size={14} />
                    </button>
                  </div>
                </div>
                <div className="dsp-budget-line">
                  <span>{spent}</span>
                  <strong data-state={budget.state}>{percent}</strong>
                </div>
                <div
                  className="dsp-budget-bar"
                  role="progressbar"
                  aria-label={budget.name}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(width)}
                  aria-valuetext={`${percent} · ${spent}`}
                >
                  <i style={{ width: `${width}%` }} />
                </div>
                <div className="dsp-budget-foot">
                  <span>{foot}</span>
                  {busy && <span className="dsp-budget-busy">{t('dashboard.budget.saving')}</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {formOpen && (
        <form
          className="dsp-budget-form"
          onSubmit={submit}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              cancelForm();
            }
          }}
        >
          <div className="dsp-budget-form-title">
            {editing ? t('dashboard.budget.edit') : t('dashboard.budget.add')}
          </div>
          <div className="dsp-budget-form-grid">
            <label className="dsp-field dsp-field-wide">
              <span>{t('dashboard.budget.name')}</span>
              <input
                ref={nameRef}
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={60}
                placeholder={t('dashboard.budget.namePlaceholder')}
                disabled={saving}
                autoComplete="off"
              />
            </label>
            <label className="dsp-field">
              <span>{t('dashboard.budget.amount')}</span>
              <input
                type="text"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                inputMode="decimal"
                placeholder={t('dashboard.budget.amountPlaceholder')}
                disabled={saving}
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <label className="dsp-field">
              <span>{t('dashboard.budget.period')}</span>
              <select
                value={period}
                onChange={(event) => setPeriod(event.target.value)}
                disabled={saving}
              >
                {['day', 'week', 'month', 'total'].map((key) => (
                  <option value={key} key={key}>{t(budgetPeriodLabelKey(key))}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="dsp-budget-form-actions">
            <button type="button" className="dsp-dash-btn" onClick={cancelForm} disabled={saving}>
              {t('dashboard.budget.cancel')}
            </button>
            <button type="submit" className="dsp-dash-btn dsp-dash-btn-primary" disabled={saving}>
              {saving ? t('dashboard.budget.saving') : t('dashboard.budget.save')}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
