/** Client locale namespace and the eight dictionaries shipped by DSH. */

import de from './locales/de.js';
import en from './locales/en.js';
import es from './locales/es.js';
import fr from './locales/fr.js';
import ja from './locales/ja.js';
import pt from './locales/pt.js';
import ru from './locales/ru.js';
import zh from './locales/zh.js';

export const NS = 'deepseekPulse';

/** Exact ids of the built-in DSH locale catalog: zh, en, ja, es, fr, de, ru, pt. */
export const dictionaries = Object.freeze({ zh, en, ja, es, fr, de, ru, pt });

export { de, en, es, fr, ja, pt, ru, zh };
