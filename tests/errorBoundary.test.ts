import { describe, expect, it } from 'vitest';
import { ERROR_BANNER_TEXT, isIgnorableError } from '../src/ui/errorBoundary';

describe('hata sınırı', () => {
  it('bant metni Türkçe ve yeniden yüklemeyi söyler', () => {
    expect(ERROR_BANNER_TEXT).toBe('Bir şeyler ters gitti — yeniden yükle');
  });

  it('zararsız ResizeObserver gürültüsü yok sayılır, gerçek hatalar sayılmaz', () => {
    expect(isIgnorableError('ResizeObserver loop completed with undelivered notifications.')).toBe(
      true,
    );
    expect(isIgnorableError("Cannot read properties of undefined (reading 'x')")).toBe(false);
  });
});
