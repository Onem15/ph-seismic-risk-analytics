import faultsGeojson from "@/data/philippineFaults.json";
import { FaultGeoJSON } from "@/utils/faultDistance";

export const philippineFaults = faultsGeojson as unknown as FaultGeoJSON;

