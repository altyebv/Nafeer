import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PrivacyPolicyContent from '../src/app/privacy/PrivacyPolicyContent';

globalThis.React = React;

describe('privacy policy links', () => {
  it('clearly links both policies from either policy page', () => {
    const nafeerMarkup = renderToStaticMarkup(createElement(PrivacyPolicyContent, {
      arabic: '',
      english: '',
      product: { ar: 'نفير', en: 'Nafeer' },
    }));
    const basheerMarkup = renderToStaticMarkup(createElement(PrivacyPolicyContent, {
      arabic: '',
      english: '',
    }));

    expect(nafeerMarkup).toContain('href="/privacy/nafeer"');
    expect(nafeerMarkup).toContain('href="/privacy"');
    expect(nafeerMarkup).toContain('خصوصية نفير');
    expect(nafeerMarkup).toContain('خصوصية بشير');
    expect(nafeerMarkup).toMatch(/aria-current="page"[^>]*href="\/privacy\/nafeer"/);
    expect(basheerMarkup).toContain('href="/privacy/nafeer"');
    expect(basheerMarkup).toContain('href="/privacy"');
    expect(basheerMarkup).toMatch(/aria-current="page"[^>]*href="\/privacy"/);
  });

  it('renders the Nafeer policy’s Basheer cross-reference as a link', () => {
    const markup = renderToStaticMarkup(createElement(PrivacyPolicyContent, {
      arabic: 'أما طلاب تطبيق بشير فتسري عليهم [سياسة خصوصية بشير](/privacy).',
      english: '',
      product: { ar: 'نفير', en: 'Nafeer' },
    }));

    expect(markup).toMatch(/<a [^>]*href="\/privacy"[^>]*>سياسة خصوصية بشير<\/a>/);
  });
});
