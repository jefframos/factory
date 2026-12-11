// catalog.ts: the saved vehicles (vehicles.json), for the game. (The Tool Studio fetches its editable copy instead, so
// saving doesn't reload it.)
import data from './vehicles.json';
import { parseVehicleCatalog, type VehicleCamera, type VehicleDef, type VehicleKind } from './VehicleTypes';

const CATALOG = parseVehicleCatalog(data);
export const VEHICLES: readonly VehicleDef[] = CATALOG.vehicles;
/** A kind of vehicle's chase camera (vehicles.json's `cameras`). */
export const vehicleCamera = (kind: VehicleKind): VehicleCamera => CATALOG.cameras[kind];
export const vehicleDef = (id: string | undefined): VehicleDef | undefined => VEHICLES.find((vehicle) => vehicle.id === id) ?? (id ? undefined : VEHICLES[0]);
