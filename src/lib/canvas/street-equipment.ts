/** Sizes shared by the street's truck, crew and the hoses that meet them, in metres (docs/UX.md §5). */

/** The truck's rear stands this far behind the pump outlet's zero, so its hose has room to come down. */
export const TRUCK_BACK_M = 1.7;
export const TRUCK_LENGTH_M = 9.8;
export const TRUCK_HEIGHT_M = 3.1;
/** Where a hose leaves the truck, from its rear. */
export const TRUCK_OUTLET_X = 0.28;

/** The rear outlets, one above the other, all within the body. */
export const outletHeightM = (index: number, count: number) => 0.95 + index * Math.min(0.36, 1.45 / Math.max(1, count - 1));

/** The nozzle in the firefighter's hands, from their feet. */
export const HANDS = { x: 0.42, y: 1.12 };
