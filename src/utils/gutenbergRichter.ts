import { GutenbergRichterPoint, GutenbergRichterResult } from "@/types/seismic";
import { linearRegression, predictLinear } from "@/utils/regression";

function createMagnitudeBins(minMagnitude: number, maxMagnitude: number, binSize: number): number[] {
  const minBin = Math.floor(minMagnitude / binSize) * binSize;
  const maxBin = Math.ceil(maxMagnitude / binSize) * binSize;

  const bins: number[] = [];
  for (let magnitude = minBin; magnitude <= maxBin; magnitude += binSize) {
    bins.push(Number(magnitude.toFixed(2)));
  }

  return bins;
}

export function calculateGutenbergRichter(
  magnitudes: number[],
  binSize = 0.5,
): GutenbergRichterResult {
  if (magnitudes.length < 2) {
    return {
      aValue: 0,
      bValue: 0,
      rSquared: 0,
      points: [],
    };
  }

  const cleanMagnitudes = magnitudes.filter((value) => Number.isFinite(value) && value >= 0);
  if (cleanMagnitudes.length < 2) {
    return {
      aValue: 0,
      bValue: 0,
      rSquared: 0,
      points: [],
    };
  }

  const minMagnitude = Math.min(...cleanMagnitudes);
  const maxMagnitude = Math.max(...cleanMagnitudes);
  const bins = createMagnitudeBins(minMagnitude, maxMagnitude, binSize);

  const pointsWithoutFit = bins
    .map((binMagnitude) => {
      const cumulativeCount = cleanMagnitudes.filter((magnitude) => magnitude >= binMagnitude).length;

      if (cumulativeCount <= 0) {
        return null;
      }

      return {
        magnitude: binMagnitude,
        cumulativeCount,
        logCumulative: Math.log10(cumulativeCount),
      };
    })
    .filter((value): value is Omit<GutenbergRichterPoint, "fittedLog"> => value !== null);

  if (pointsWithoutFit.length < 2) {
    return {
      aValue: 0,
      bValue: 0,
      rSquared: 0,
      points: [],
    };
  }

  const x = pointsWithoutFit.map((point) => point.magnitude);
  const y = pointsWithoutFit.map((point) => point.logCumulative);
  const regression = linearRegression(x, y);

  const points = pointsWithoutFit.map((point) => ({
    ...point,
    fittedLog: predictLinear(regression, point.magnitude),
  }));

  return {
    aValue: regression.intercept,
    bValue: -regression.slope,
    rSquared: regression.rSquared,
    points,
  };
}
