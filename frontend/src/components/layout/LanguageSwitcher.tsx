import { Globe2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';

export function LanguageSwitcher() {
  const { t } = useTranslation();

  return (
    <label className="language-switcher">
      <Globe2 size={16} aria-hidden="true" />
      <span className="sr-only">{t('Website language')}</span>
      <select
        aria-label={t('Website language')}
        value={i18n.resolvedLanguage === 'kn' ? 'kn' : 'en'}
        onChange={(event) => void i18n.changeLanguage(event.target.value)}
      >
        <option value="en">English</option>
        <option value="kn">ಕನ್ನಡ</option>
      </select>
    </label>
  );
}
