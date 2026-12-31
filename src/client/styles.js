/** Ordered CSS composition for the single style element owned by the dock entry. */

import base from './styles.css';
import cost from './cost-styles.css';
import detail from './detail-styles.css';
import inline from './inline-styles.css';
import glass from './glass-styles.css';
import responsive from './responsive.css';
import dashboard from './dashboard.css';

export default [base, cost, detail, inline, glass, responsive, dashboard].join('\n');
