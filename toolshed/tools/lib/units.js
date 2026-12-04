// Unit conversion. Linear units are [id, label, size in the category's base unit];
// temperature and fuel economy use explicit to/from-base functions.

const lin = (units) => units.map(([id, label, f]) => ({ id, label, to: v => v * f, from: v => v / f }));
const fn = (id, label, to, from) => ({ id, label, to, from });
const recip = k => v => k / v; // reciprocal scales are their own inverse
const L_PER_GAL_US = 3.785411784, L_PER_GAL_UK = 4.54609, KM_PER_MI = 1.609344;

export const CATEGORIES = {
  length: { name: 'Length', units: lin([
    ['nm', 'Nanometer', 1e-9], ['um', 'Micrometer', 1e-6], ['mm', 'Millimeter', 1e-3], ['cm', 'Centimeter', 1e-2], ['m', 'Meter', 1],
    ['km', 'Kilometer', 1e3], ['in', 'Inch', 0.0254], ['ft', 'Foot', 0.3048], ['yd', 'Yard', 0.9144], ['mi', 'Mile', 1609.344], ['nmi', 'Nautical mile', 1852]]) },
  mass: { name: 'Mass', units: lin([
    ['mg', 'Milligram', 1e-6], ['g', 'Gram', 1e-3], ['kg', 'Kilogram', 1], ['t', 'Tonne', 1e3], ['oz', 'Ounce', 0.028349523125],
    ['lb', 'Pound', 0.45359237], ['st', 'Stone', 6.35029318], ['ton_us', 'Short ton (US)', 907.18474], ['ton_uk', 'Long ton (UK)', 1016.0469088]]) },
  temperature: { name: 'Temperature', units: [
    fn('C', 'Celsius', v => v + 273.15, k => k - 273.15),
    fn('F', 'Fahrenheit', v => (v + 459.67) * 5 / 9, k => k * 9 / 5 - 459.67),
    fn('K', 'Kelvin', v => v, k => k),
    fn('R', 'Rankine', v => v * 5 / 9, k => k * 9 / 5)] },
  volume: { name: 'Volume', units: lin([
    ['ml', 'Milliliter', 1e-3], ['l', 'Liter', 1], ['m3', 'Cubic meter', 1e3], ['tsp', 'Teaspoon (US)', 0.00492892159375],
    ['tbsp', 'Tablespoon (US)', 0.01478676478125], ['floz', 'Fluid ounce (US)', 0.0295735295625], ['cup', 'Cup (US)', 0.2365882365],
    ['pt', 'Pint (US)', 0.473176473], ['qt', 'Quart (US)', 0.946352946], ['gal', 'Gallon (US)', L_PER_GAL_US],
    ['floz_uk', 'Fluid ounce (imperial)', 0.0284130625], ['pt_uk', 'Pint (imperial)', 0.56826125], ['qt_uk', 'Quart (imperial)', 1.1365225],
    ['gal_uk', 'Gallon (imperial)', L_PER_GAL_UK], ['in3', 'Cubic inch', 0.016387064], ['ft3', 'Cubic foot', 28.316846592]]) },
  area: { name: 'Area', units: lin([
    ['mm2', 'Square millimeter', 1e-6], ['cm2', 'Square centimeter', 1e-4], ['m2', 'Square meter', 1], ['ha', 'Hectare', 1e4],
    ['km2', 'Square kilometer', 1e6], ['in2', 'Square inch', 0.00064516], ['ft2', 'Square foot', 0.09290304], ['yd2', 'Square yard', 0.83612736],
    ['ac', 'Acre', 4046.8564224], ['mi2', 'Square mile', 2589988.110336]]) },
  speed: { name: 'Speed', units: lin([
    ['mps', 'Meter per second', 1], ['kph', 'Kilometer per hour', 1 / 3.6], ['mph', 'Mile per hour', 0.44704], ['kn', 'Knot', 1852 / 3600], ['fps', 'Foot per second', 0.3048]]) },
  time: { name: 'Time', units: lin([
    ['ns', 'Nanosecond', 1e-9], ['us', 'Microsecond', 1e-6], ['ms', 'Millisecond', 1e-3], ['s', 'Second', 1], ['min', 'Minute', 60], ['h', 'Hour', 3600],
    ['d', 'Day', 86400], ['wk', 'Week', 604800], ['mo', 'Month (average)', 2629746], ['yr', 'Year (365.2425 days)', 31556952]]) },
  digital: { name: 'Digital storage', units: lin([
    ['bit', 'Bit', 1 / 8], ['B', 'Byte', 1], ['kbit', 'Kilobit', 125], ['Mbit', 'Megabit', 125e3], ['Gbit', 'Gigabit', 125e6],
    ['kB', 'Kilobyte (kB)', 1e3], ['MB', 'Megabyte (MB)', 1e6], ['GB', 'Gigabyte (GB)', 1e9], ['TB', 'Terabyte (TB)', 1e12], ['PB', 'Petabyte (PB)', 1e15],
    ['KiB', 'Kibibyte (KiB)', 2 ** 10], ['MiB', 'Mebibyte (MiB)', 2 ** 20], ['GiB', 'Gibibyte (GiB)', 2 ** 30], ['TiB', 'Tebibyte (TiB)', 2 ** 40], ['PiB', 'Pebibyte (PiB)', 2 ** 50]]) },
  pressure: { name: 'Pressure', units: lin([
    ['Pa', 'Pascal', 1], ['kPa', 'Kilopascal', 1e3], ['MPa', 'Megapascal', 1e6], ['bar', 'Bar', 1e5], ['mbar', 'Millibar', 100],
    ['atm', 'Atmosphere', 101325], ['psi', 'Pound per square inch', 6894.757293168361], ['mmHg', 'Millimeter of mercury', 133.322387415],
    ['inHg', 'Inch of mercury', 3386.389], ['torr', 'Torr', 101325 / 760]]) },
  energy: { name: 'Energy', units: lin([
    ['J', 'Joule', 1], ['kJ', 'Kilojoule', 1e3], ['MJ', 'Megajoule', 1e6], ['cal', 'Calorie', 4.184], ['kcal', 'Kilocalorie', 4184],
    ['Wh', 'Watt-hour', 3600], ['kWh', 'Kilowatt-hour', 3.6e6], ['BTU', 'BTU (IT)', 1055.05585262], ['eV', 'Electronvolt', 1.602176634e-19],
    ['ftlbf', 'Foot-pound', 1.3558179483314004]]) },
  angle: { name: 'Angle', units: lin([
    ['deg', 'Degree', 1], ['rad', 'Radian', 180 / Math.PI], ['grad', 'Gradian', 0.9], ['arcmin', 'Arcminute', 1 / 60], ['arcsec', 'Arcsecond', 1 / 3600], ['turn', 'Turn', 360]]) },
  fuel: { name: 'Fuel economy', units: [ // base: liters per 100 km
    fn('l100km', 'Liters per 100 km', v => v, v => v),
    fn('kml', 'Kilometers per liter', recip(100), recip(100)),
    fn('mpg_us', 'Miles per gallon (US)', recip(100 * L_PER_GAL_US / KM_PER_MI), recip(100 * L_PER_GAL_US / KM_PER_MI)),
    fn('mpg_uk', 'Miles per gallon (UK)', recip(100 * L_PER_GAL_UK / KM_PER_MI), recip(100 * L_PER_GAL_UK / KM_PER_MI))] },
};

export function findUnit(cat, id) {
  const u = CATEGORIES[cat]?.units.find(u => u.id === id);
  if (!u) throw new Error(`Unknown unit ${cat}/${id}`);
  return u;
}

export const convert = (cat, value, from, to) => findUnit(cat, to).from(findUnit(cat, from).to(value));

/** The value expressed in every unit of the category: [{ id, label, value }]. */
export const convertAll = (cat, value, from) => {
  const base = findUnit(cat, from).to(value);
  return CATEGORIES[cat].units.map(u => ({ id: u.id, label: u.label, value: u.from(base) }));
};

/** Round to 10 significant digits for display; non-finite values (e.g. 0 mpg) show as a dash. */
export const fmt = v => Number.isFinite(v) ? String(Number(v.toPrecision(10))) : '—';
