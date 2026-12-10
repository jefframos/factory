// catalog.ts: the saved vehicles (vehicles.json), for the game. (The Tool Studio fetches its editable copy instead, so
// saving doesn't reload it.)
import data from './vehicles.json';
import { parseVehicleCatalog, type VehicleDef } from './VehicleTypes';

export const VEHICLES: readonly VehicleDef[] = parseVehicleCatalog(data).vehicles;
export const vehicleDef = (id: string | undefined): VehicleDef | undefined => VEHICLES.find((vehicle) => vehicle.id === id) ?? (id ? undefined : VEHICLES[0]);
