/**
 * Makes weather on a developer's computer, so a weather plan has something to react to.
 * pnpm forecast 48220 snow 3      three inches of snow, over by an hour from now
 * pnpm forecast 48220 snow 0      calls it off again
 */
import { forecast } from './local.ts';

const [zip = '48220', weather = 'snow', amount = '3'] = process.argv.slice(2);
forecast(zip, weather, Number(amount));
console.log(`Forecast for ${zip}: ${amount} of ${weather}. Weather plans there react in a moment.`);
