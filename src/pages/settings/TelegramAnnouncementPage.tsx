import React, { useEffect, useState } from 'react';
import {
  Send,
  Save,
  ExternalLink,
  AlertTriangle,
  Copy,
  Check,
  Loader2,
  Link as LinkIcon,
  Type,
  AlignLeft,
  MousePointerClick,
  Megaphone,
  Sparkles,
  Bell,
  BookOpen,
  Award,
  Smartphone,
  Info,
  Palette,
  X,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { Switch } from '../../components/common/Switch';
import { Badge } from '../../components/common/Badge';
import {
  siteSettingsService,
  DEFAULT_TELEGRAM_SETTINGS,
  SITE_SETTINGS_MIGRATION_SQL,
  isValidAnnouncementUrl,
  isValidHexColor,
  type AnnouncementIconKey,
  type TelegramAnnouncementSettings,
} from '../../services/siteSettingsService';
import { formatDate } from '../../lib/utils';

const ICON_OPTIONS: Array<{
  key: AnnouncementIconKey;
  label: string;
  render: (cls?: string) => React.ReactNode;
}> = [
  { key: 'telegram', label: 'Telegram', render: (cls = 'w-4 h-4') => <Send className={cls} /> },
  { key: 'megaphone', label: 'Megaphone', render: (cls = 'w-4 h-4') => <Megaphone className={cls} /> },
  { key: 'bell', label: 'Alert', render: (cls = 'w-4 h-4') => <Bell className={cls} /> },
  { key: 'sparkles', label: 'New / Offer', render: (cls = 'w-4 h-4') => <Sparkles className={cls} /> },
  { key: 'book', label: 'Study', render: (cls = 'w-4 h-4') => <BookOpen className={cls} /> },
  { key: 'award', label: 'Exam / Result', render: (cls = 'w-4 h-4') => <Award className={cls} /> },
  { key: 'smartphone', label: 'App', render: (cls = 'w-4 h-4') => <Smartphone className={cls} /> },
  { key: 'info', label: 'Info', render: (cls = 'w-4 h-4') => <Info className={cls} /> },
];

const COLOR_PRESETS = [
  { label: 'Telegram Blue', hex: '#0088cc' },
  { label: 'CCC Purple', hex: '#6610f2' },
  { label: 'Emerald', hex: '#059669' },
  { label: 'Royal Blue', hex: '#2563eb' },
  { label: 'Amber', hex: '#d97706' },
  { label: 'Crimson', hex: '#e11d48' },
];

export const TelegramAnnouncementPage: React.FC = () => {
  const { success, error: toastError } = useToast();

  const [form, setForm] = useState<TelegramAnnouncementSettings>(DEFAULT_TELEGRAM_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | undefined>();
  const [urlError, setUrlError] = useState<string | undefined>();
  const [colorError, setColorError] = useState<string | undefined>();
  const [copiedSql, setCopiedSql] = useState(false);

  useEffect(() => {
    const loadSettings = async () => {
      setLoading(true);
      try {
        const res = await siteSettingsService.getTelegramAnnouncement();
        setForm(res.settings);
        setUpdatedAt(res.updatedAt);
        setTableMissing(Boolean(res.tableMissing));
      } catch (err: any) {
        toastError('Failed to Load Settings', err?.message || 'Unable to fetch announcement settings.');
      } finally {
        setLoading(false);
      }
    };
    loadSettings();
  }, []);

  const handleCopySql = () => {
    navigator.clipboard.writeText(SITE_SETTINGS_MIGRATION_SQL);
    setCopiedSql(true);
    success('SQL Copied', 'Paste and run this in your Supabase SQL Editor.');
    setTimeout(() => setCopiedSql(false), 2500);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setUrlError(undefined);
    setColorError(undefined);

    if ((form.enabled || form.link_url.trim().length > 0) && !isValidAnnouncementUrl(form.link_url)) {
      const msg = 'Enter a valid HTTPS URL (e.g. https://t.me/channel) or internal path (e.g. /tests).';
      setUrlError(msg);
      toastError('Invalid Link URL', msg);
      return;
    }

    if (!isValidHexColor(form.button_color)) {
      const msg = 'Enter a valid 6-digit hex color (e.g. #0088cc).';
      setColorError(msg);
      toastError('Invalid Color', msg);
      return;
    }

    setSaving(true);
    try {
      const res = await siteSettingsService.saveTelegramAnnouncement(form);
      setForm(res.settings);
      setUpdatedAt(res.updatedAt);
      setTableMissing(false);
      success(
        'Announcement Saved',
        res.settings.enabled
          ? 'Announcement bar is now LIVE across public pages.'
          : 'Announcement bar is saved and currently OFF.'
      );
    } catch (err: any) {
      toastError('Save Failed', err?.message || 'Could not save announcement settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-lavender-500" />
      </div>
    );
  }

  const activeIcon =
    ICON_OPTIONS.find((opt) => opt.key === form.icon) ?? ICON_OPTIONS[0];
  const previewColor = isValidHexColor(form.button_color)
    ? form.button_color
    : '#0088cc';

  return (
    <div className="max-w-4xl space-y-6">
      {/* Header Card */}
      <div className="p-6 rounded-3xl bg-background-card border border-dark-border shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div
            className="w-12 h-12 rounded-2xl text-white flex items-center justify-center shrink-0 shadow-sm"
            style={{ backgroundColor: previewColor }}
          >
            {activeIcon.render('w-6 h-6')}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-extrabold text-white">Global Announcement Bar</h2>
              <Badge variant={form.enabled ? 'success' : 'neutral'} dot>
                {form.enabled ? 'Active' : 'Disabled'}
              </Badge>
            </div>
            <p className="text-xs text-dark-muted mt-0.5">
              Multi-purpose announcement banner below the website navbar (Telegram, exam alerts, notes, offers, or internal links).
            </p>
            {updatedAt && (
              <p className="text-[11px] text-dark-dim mt-1">
                Last updated: {formatDate(updatedAt)}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Missing Table Setup Notice */}
      {tableMissing && (
        <div className="p-5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 flex-1">
              <h3 className="text-sm font-bold text-amber-200">
                Database Table Setup Required (`public.site_settings`)
              </h3>
              <p className="text-xs text-amber-200/80 leading-relaxed">
                Run the migration SQL once in your Supabase SQL Editor to enable persistent global settings with admin-only RLS and server-side validation.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleCopySql}
              leftIcon={copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            >
              {copiedSql ? 'Copied' : 'Copy SQL'}
            </Button>
          </div>
        </div>
      )}

      {/* Configuration Form */}
      <form
        onSubmit={handleSave}
        className="p-6 rounded-3xl bg-background-card border border-dark-border shadow-card space-y-6"
      >
        {/* Enable Toggle */}
        <div className="p-4 rounded-2xl bg-background-elevated/70 border border-dark-border flex items-center justify-between gap-4">
          <Switch
            checked={form.enabled}
            onChange={(checked) => setForm((prev) => ({ ...prev, enabled: checked }))}
            label="Enable announcement bar"
            description="When ON, the banner appears below the navbar on all eligible public pages (hidden during active mock tests)."
          />
        </div>

        {/* Icon Picker */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold uppercase tracking-wider text-dark-muted">
            Banner Icon
          </label>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
            {ICON_OPTIONS.map((opt) => {
              const selected = form.icon === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, icon: opt.key }))}
                  className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border text-xs transition-all cursor-pointer ${
                    selected
                      ? 'bg-lavender-600/20 border-lavender-500 text-white shadow-xs'
                      : 'bg-background-elevated/60 border-dark-border text-dark-muted hover:text-white hover:border-dark-dim'
                  }`}
                >
                  {opt.render('w-4 h-4')}
                  <span className="text-[10px] font-medium truncate w-full text-center">
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Button & Accent Color Picker */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold uppercase tracking-wider text-dark-muted">
            Button & Accent Color
          </label>
          <div className="flex flex-wrap items-center gap-2.5">
            {COLOR_PRESETS.map((preset) => {
              const isSelected = form.button_color.toLowerCase() === preset.hex.toLowerCase();
              return (
                <button
                  key={preset.hex}
                  type="button"
                  title={preset.label}
                  onClick={() => {
                    setForm((prev) => ({ ...prev, button_color: preset.hex }));
                    setColorError(undefined);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                    isSelected
                      ? 'border-white bg-background-elevated text-white'
                      : 'border-dark-border bg-background-elevated/50 text-dark-muted hover:text-white'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/20"
                    style={{ backgroundColor: preset.hex }}
                  />
                  <span>{preset.label}</span>
                </button>
              );
            })}

            <div className="flex items-center gap-2 ml-auto">
              <input
                type="color"
                aria-label="Pick custom color"
                value={previewColor}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, button_color: e.target.value }));
                  setColorError(undefined);
                }}
                className="w-9 h-9 rounded-lg border border-dark-border bg-transparent cursor-pointer p-0.5"
              />
              <div className="w-28">
                <Input
                  value={form.button_color}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, button_color: e.target.value }));
                    if (colorError) setColorError(undefined);
                  }}
                  placeholder="#0088cc"
                  leftIcon={<Palette className="w-3.5 h-3.5" />}
                  error={colorError}
                  maxLength={7}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Title & Button Text */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input
            label="Announcement title"
            value={form.title}
            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
            placeholder="Join CCC Guru on Telegram"
            leftIcon={<Type className="w-4 h-4" />}
            maxLength={120}
            required
          />

          <Input
            label="Button text"
            value={form.button_text}
            onChange={(e) => setForm((prev) => ({ ...prev, button_text: e.target.value }))}
            placeholder="Join Now"
            leftIcon={<MousePointerClick className="w-4 h-4" />}
            maxLength={40}
            required
          />
        </div>

        {/* Description */}
        <Input
          label="Announcement description"
          value={form.description}
          onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
          placeholder="Free CCC Mock Tests, Study Notes & Exam Updates"
          leftIcon={<AlignLeft className="w-4 h-4" />}
          maxLength={240}
          required
        />

        {/* Destination URL + New Tab */}
        <div className="space-y-3">
          <Input
            label="Destination link URL"
            value={form.link_url}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, link_url: e.target.value }));
              if (urlError) setUrlError(undefined);
            }}
            placeholder="https://t.me/your_channel or /tests"
            leftIcon={<LinkIcon className="w-4 h-4" />}
            error={urlError}
            helperText="Supports any https:// URL (Telegram, YouTube, PDF, etc.) or internal website path (/tests, /download)."
            required={form.enabled}
          />

          <Switch
            checked={form.open_in_new_tab}
            onChange={(checked) => setForm((prev) => ({ ...prev, open_in_new_tab: checked }))}
            label="Open link in new tab"
            size="sm"
          />
        </div>

        {/* Cancel / Dismiss Options */}
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-background-elevated/70 border border-dark-border">
            <Switch
              checked={form.dismissible}
              onChange={(checked) => setForm((prev) => ({ ...prev, dismissible: checked }))}
              label="Allow users to cancel / dismiss banner"
              description="Show an X (close) button on the announcement bar."
            />
          </div>

          {form.dismissible && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-dark-muted">
                Cancel / Dismiss Button Behavior
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, dismiss_behavior: 'until_refresh' }))}
                  className={`px-4 py-3 rounded-xl border text-center text-sm font-semibold transition-all cursor-pointer ${
                    form.dismiss_behavior !== 'persistent'
                      ? 'bg-lavender-600/20 border-lavender-500 text-white'
                      : 'bg-background-elevated/50 border-dark-border text-dark-muted hover:text-white'
                  }`}
                >
                  Hide until page refresh
                </button>

                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, dismiss_behavior: 'persistent' }))}
                  className={`px-4 py-3 rounded-xl border text-center text-sm font-semibold transition-all cursor-pointer ${
                    form.dismiss_behavior === 'persistent'
                      ? 'bg-lavender-600/20 border-lavender-500 text-white'
                      : 'bg-background-elevated/50 border-dark-border text-dark-muted hover:text-white'
                  }`}
                >
                  Hide permanently
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Live Preview */}
        <div className="space-y-2 pt-2">
          <span className="block text-xs font-semibold uppercase tracking-wider text-dark-muted">
            Live Website Preview
          </span>
          <div
            className="rounded-xl overflow-hidden border px-4 py-2.5 bg-white text-slate-900"
            style={{
              backgroundColor: `color-mix(in srgb, ${previewColor} 8%, #ffffff)`,
              borderColor: `color-mix(in srgb, ${previewColor} 25%, #e2e8f0)`,
            }}
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-7 h-7 rounded-full text-white flex items-center justify-center shrink-0 shadow-xs"
                  style={{ backgroundColor: previewColor }}
                >
                  {activeIcon.render('w-3.5 h-3.5')}
                </span>
                <div className="flex flex-col md:flex-row md:items-center gap-0.5 md:gap-2 text-xs sm:text-sm min-w-0">
                  <span className="font-bold text-slate-900">
                    {form.title || DEFAULT_TELEGRAM_SETTINGS.title}
                  </span>
                  <span className="hidden md:inline text-slate-400">·</span>
                  <span className="text-slate-600 truncate">
                    {form.description || DEFAULT_TELEGRAM_SETTINGS.description}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3.5 py-1.5 rounded-lg text-white text-xs font-semibold shrink-0 shadow-xs"
                  style={{ backgroundColor: previewColor }}
                >
                  <span>{form.button_text || DEFAULT_TELEGRAM_SETTINGS.button_text}</span>
                  {form.open_in_new_tab && <ExternalLink className="w-3.5 h-3.5" />}
                </span>
                {form.dismissible && (
                  <span className="p-1.5 rounded-lg text-slate-400">
                    <X className="w-4 h-4" />
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-3 border-t border-dark-border/80">
          <Button
            type="submit"
            variant="primary"
            isLoading={saving}
            disabled={tableMissing}
            leftIcon={<Save className="w-4 h-4" />}
          >
            Save changes
          </Button>
        </div>
      </form>
    </div>
  );
};
