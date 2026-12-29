import {
  Component,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import {
  createPluginClient,
  type TriggerInputPayload,
  type XStarterSDK,
} from '@xstarter/plugin-sdk';
import {
  applyHostLanguage,
  applyHostPlatform,
  applyHostTheme,
  buildPlatformCapabilities,
  computeDropdownPlacement,
  isImeComposing,
  resolvePlatformCapabilities,
  type DropdownPlacement,
  type PlatformCapabilities,
  type PluginLanguage,
  type PluginTheme,
} from './runtime.js';

export interface XsSelectOption<T extends string | number = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export interface XsSelectProps<T extends string | number = string> {
  value: T | '';
  options: ReadonlyArray<XsSelectOption<T>>;
  onChange: (value: T) => void;
  placeholder?: string;
  ariaLabel?: string;
  id?: string;
  className?: string;
  disabled?: boolean;
  maxMenuHeight?: number;
}

/**
 * Pure-DOM accessible dropdown selector designed for cross-platform xstarter WebViews.
 *
 * Avoids native `<select>` elements because on Linux (Tauri / WebKitGTK), native `<select>`
 * spawns an unmanaged GTK popup window (`GtkMenu`), which steals OS focus from frameless
 * hide-on-blur launcher windows (hiding the plugin page while leaving an orphaned dropdown)
 * and can trigger WebKitGTK DMA-BUF / iframe compositing blank screens.
 */
export function XsSelect<T extends string | number = string>({
  value,
  options,
  onChange,
  placeholder,
  ariaLabel,
  id,
  className,
  disabled = false,
  maxMenuHeight = 260,
}: XsSelectProps<T>) {
  const autoId = useId();
  const triggerId = id ?? `xs-select-${autoId}`;
  const listboxId = `${triggerId}-listbox`;

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLUListElement | null>(null);
  const typeaheadRef = useRef<{ query: string; timer: number | null }>({ query: '', timer: null });

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [placement, setPlacement] = useState<DropdownPlacement | null>(null);

  const selectedIndex = useMemo(
    () => options.findIndex((opt) => opt.value === value),
    [options, value],
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const findNextEnabled = useCallback(
    (start: number, step: 1 | -1): number => {
      if (options.length === 0) return -1;
      for (let i = 0; i < options.length; i += 1) {
        const idx = (start + step * i + options.length) % options.length;
        if (!options[idx]?.disabled) return idx;
      }
      return -1;
    },
    [options],
  );

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const menuWidth = menuRef.current?.offsetWidth;
    setPlacement(
      computeDropdownPlacement(
        rect,
        { width: window.innerWidth, height: window.innerHeight },
        { desiredHeight: maxMenuHeight, preferredWidth: menuWidth },
      ),
    );
  }, [maxMenuHeight]);

  const openMenu = useCallback(
    (initialIdx?: number) => {
      if (disabled || options.length === 0) return;
      const fallbackIdx =
        selectedIndex >= 0 && !options[selectedIndex]?.disabled
          ? selectedIndex
          : findNextEnabled(0, 1);
      setActiveIndex(initialIdx !== undefined ? initialIdx : fallbackIdx);
      setOpen(true);
    },
    [disabled, options, selectedIndex, findNextEnabled],
  );

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    setActiveIndex(-1);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const commitIndex = useCallback(
    (idx: number) => {
      const opt = options[idx];
      if (!opt || opt.disabled) return;
      onChange(opt.value);
      closeMenu(true);
    },
    [options, onChange, closeMenu],
  );

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const raf = window.requestAnimationFrame(() => updatePosition());
    return () => window.cancelAnimationFrame(raf);
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const item = menuRef.current?.children[activeIndex] as HTMLElement | undefined;
    if (item && typeof item.scrollIntoView === 'function') {
      item.scrollIntoView({ block: 'nearest' });
    }
  }, [open, activeIndex]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        (triggerRef.current?.contains(target) || menuRef.current?.contains(target))
      ) {
        return;
      }
      closeMenu(false);
    };

    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) {
        return;
      }
      closeMenu(false);
    };

    const onResize = () => updatePosition();
    const onWindowBlur = () => closeMenu(false);

    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onWindowBlur);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [open, closeMenu, updatePosition]);

  useEffect(() => {
    return () => {
      if (typeaheadRef.current.timer !== null) {
        window.clearTimeout(typeaheadRef.current.timer);
      }
    };
  }, []);

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled || isImeComposing(e)) return;

    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        openMenu(selectedIndex >= 0 ? selectedIndex : findNextEnabled(options.length - 1, -1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        openMenu(findNextEnabled(0, 1));
      } else if (e.key === 'End') {
        e.preventDefault();
        openMenu(findNextEnabled(options.length - 1, -1));
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActiveIndex((prev) => findNextEnabled(prev < 0 ? 0 : prev + 1, 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActiveIndex((prev) => findNextEnabled(prev < 0 ? options.length - 1 : prev - 1, -1));
        break;
      case 'Home':
        e.preventDefault();
        setActiveIndex(findNextEnabled(0, 1));
        break;
      case 'End':
        e.preventDefault();
        setActiveIndex(findNextEnabled(options.length - 1, -1));
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (activeIndex >= 0) {
          commitIndex(activeIndex);
        } else {
          closeMenu(true);
        }
        break;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
        break;
      case 'Tab':
        closeMenu(false);
        break;
      default: {
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const state = typeaheadRef.current;
          if (state.timer !== null) window.clearTimeout(state.timer);
          state.query += e.key.toLowerCase();
          state.timer = window.setTimeout(() => {
            state.query = '';
            state.timer = null;
          }, 500);
          const matchIdx = options.findIndex(
            (opt) => !opt.disabled && opt.label.toLowerCase().startsWith(state.query),
          );
          if (matchIdx >= 0) {
            setActiveIndex(matchIdx);
          }
        }
      }
    }
  };

  const displayLabel = selectedOption?.label ?? placeholder ?? '';
  const isPlaceholder = !selectedOption;
  const activeOptionId = open && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined;

  return (
    <>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
        aria-label={ariaLabel}
        className={`xs-select xs-select-trigger${isPlaceholder ? ' is-placeholder' : ''}${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
        onClick={() => (open ? closeMenu(true) : openMenu())}
        onKeyDown={handleKeyDown}
      >
        <span className="xs-select-label">{displayLabel}</span>
        <svg
          className="xs-select-chevron"
          width="12"
          height="12"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 6l4 4 4-4" />
        </svg>
      </button>

      {open &&
        placement &&
        typeof document !== 'undefined' &&
        createPortal(
          <ul
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            className={`xs-select-popover xs-select-popover-${placement.placement}`}
            style={{
              top: placement.top,
              bottom: placement.bottom,
              left: placement.left,
              minWidth: placement.minWidth,
              maxWidth: placement.maxWidth,
              maxHeight: placement.maxHeight,
            }}
          >
            {options.map((opt, idx) => {
              const isSelected = idx === selectedIndex;
              const isActive = idx === activeIndex;
              return (
                <li
                  key={String(opt.value)}
                  id={`${listboxId}-opt-${idx}`}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={opt.disabled || undefined}
                  className={`xs-select-option${isSelected ? ' is-selected' : ''}${isActive ? ' is-active' : ''}${opt.disabled ? ' is-disabled' : ''}`}
                  onMouseEnter={() => {
                    if (!opt.disabled) setActiveIndex(idx);
                  }}
                  onPointerDown={(e) => {
                    // Prevent button blur before option selection completes
                    e.preventDefault();
                  }}
                  onClick={() => commitIndex(idx)}
                >
                  <span className="xs-select-option-label">{opt.label}</span>
                  {isSelected && (
                    <svg
                      className="xs-select-check"
                      width="12"
                      height="12"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3.5 8.5l3 3 6-7" />
                    </svg>
                  )}
                </li>
              );
            })}
          </ul>,
          document.body,
        )}
    </>
  );
}

export interface PluginErrorBoundaryProps {
  children: ReactNode;
  pluginName?: string;
}

interface PluginErrorBoundaryState {
  error: Error | null;
}

/**
 * Catches unexpected runtime errors so plugins never white-screen inside the host WebView.
 */
export class PluginErrorBoundary extends Component<
  PluginErrorBoundaryProps,
  PluginErrorBoundaryState
> {
  state: PluginErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): PluginErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[xstarter-plugin] Uncaught render error:', error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    const isZh =
      typeof document === 'undefined' || !document.documentElement.lang.toLowerCase().startsWith('en');

    return (
      <div className="xs-error-boundary" role="alert">
        <div className="xs-error-card">
          <h2 className="xs-error-title">
            {isZh
              ? `${this.props.pluginName ?? '插件'}遇到意外错误`
              : `${this.props.pluginName ?? 'Plugin'} encountered an unexpected error`}
          </h2>
          <p className="xs-error-message">{error.message || String(error)}</p>
          <div className="xs-group">
            <button type="button" className="xs-btn primary" onClick={this.handleReset}>
              {isZh ? '重试恢复' : 'Try Again'}
            </button>
            <button
              type="button"
              className="xs-btn"
              onClick={() => window.location.reload()}
            >
              {isZh ? '重新加载页面' : 'Reload View'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export interface UsePluginHostOptions {
  titles?: { zh: string; en: string };
  onTriggerInput?: (payload: TriggerInputPayload) => void;
  onQueryChange?: (query: string) => void;
  onReady?: (sdk: XStarterSDK) => void;
}

export interface PluginHostState {
  sdkRef: RefObject<XStarterSDK | null>;
  lang: PluginLanguage;
  isZh: boolean;
  theme: PluginTheme;
  platform: PlatformCapabilities;
}

/**
 * Shared React hook that initializes the xstarter SDK bridge, syncs host theme/language/platform
 * onto `<html>` (`data-theme`, `data-platform`, `lang`, `color-scheme`), and exposes stable callbacks.
 */
export function usePluginHost(options: UsePluginHostOptions = {}): PluginHostState {
  const sdkRef = useRef<XStarterSDK | null>(null);
  const onTriggerRef = useRef(options.onTriggerInput);
  const onQueryRef = useRef(options.onQueryChange);
  const onReadyRef = useRef(options.onReady);
  const titlesRef = useRef(options.titles);

  onTriggerRef.current = options.onTriggerInput;
  onQueryRef.current = options.onQueryChange;
  onReadyRef.current = options.onReady;
  titlesRef.current = options.titles;

  const [lang, setLang] = useState<PluginLanguage>('zh-CN');
  const [theme, setTheme] = useState<PluginTheme>(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light',
  );
  const [platform, setPlatform] = useState<PlatformCapabilities>(() => buildPlatformCapabilities());

  useEffect(() => {
    applyHostLanguage(lang, titlesRef.current);
  }, [lang]);

  useEffect(() => {
    applyHostPlatform(platform.os);
  }, [platform.os]);

  useEffect(() => {
    const sdk = createPluginClient();
    sdkRef.current = sdk;

    const offTheme = sdk.onThemeChange((nextTheme) => {
      applyHostTheme(nextTheme);
      setTheme(nextTheme);
    });

    const offLang = sdk.onLanguageChange((nextLang) => {
      setLang(nextLang);
    });

    const offTrigger = sdk.onTriggerInput((payload) => {
      onTriggerRef.current?.(payload);
    });

    const offQuery = sdk.onQueryChange((query) => {
      onQueryRef.current?.(query);
    });

    let active = true;
    void resolvePlatformCapabilities(sdk).then((caps) => {
      if (!active) return;
      applyHostPlatform(caps.os);
      setPlatform(caps);
    });

    onReadyRef.current?.(sdk);

    return () => {
      active = false;
      offTheme();
      offLang();
      offTrigger();
      offQuery();
      sdk.destroy();
      sdkRef.current = null;
    };
  }, []);

  return {
    sdkRef,
    lang,
    isZh: lang === 'zh-CN',
    theme,
    platform,
  };
}
