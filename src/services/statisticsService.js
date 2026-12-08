/*
 * Statistics in plain JavaScript: averages, spread, correlation, regression,
 * distances and principal components. No React, no Parse and no AI.
 *
 * Every function takes plain arrays of numbers, so it can be checked by hand
 * against textbook examples (see tests/statistics.test.js).
 */

export const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);

export const mean = (numbers) => (numbers.length === 0 ? NaN : sum(numbers) / numbers.length);

// The value below which `p` (0 to 1) of the numbers fall, by linear
// interpolation between the closest ranks (the method spreadsheets use).
export function quantile(numbers, p) {
  if (numbers.length === 0) return NaN;
  const sorted = [...numbers].sort((a, b) => a - b);
  const place = (sorted.length - 1) * p;
  const below = Math.floor(place);
  const above = Math.ceil(place);
  return sorted[below] + (sorted[above] - sorted[below]) * (place - below);
}

export const median = (numbers) => quantile(numbers, 0.5);

// Sample standard deviation (divides by n - 1).
export function standardDeviation(numbers) {
  if (numbers.length < 2) return NaN;
  const average = mean(numbers);
  return Math.sqrt(sum(numbers.map((number) => (number - average) ** 2)) / (numbers.length - 1));
}

// Median absolute deviation: a measure of spread that a few extreme values
// cannot drag around, unlike the standard deviation.
export function medianAbsoluteDeviation(numbers) {
  const middle = median(numbers);
  return median(numbers.map((number) => Math.abs(number - middle)));
}

// Skewness (adjusted Fisher-Pearson): 0 is symmetric, positive has a long
// right tail.
export function skewness(numbers) {
  const n = numbers.length;
  if (n < 3) return NaN;
  const average = mean(numbers);
  const sd = standardDeviation(numbers);
  if (!sd) return 0;
  const cubed = sum(numbers.map((number) => ((number - average) / sd) ** 3));
  return (n / ((n - 1) * (n - 2))) * cubed;
}

// Everything the "describe" analysis reports for one number column.
export function describeNumbers(numbers) {
  return {
    count: numbers.length,
    mean: mean(numbers),
    median: median(numbers),
    standardDeviation: standardDeviation(numbers),
    min: numbers.length ? Math.min(...numbers) : NaN,
    q1: quantile(numbers, 0.25),
    q3: quantile(numbers, 0.75),
    max: numbers.length ? Math.max(...numbers) : NaN,
    skewness: skewness(numbers),
  };
}

// Ranks from 1, with tied values sharing the average of their ranks.
export function rank(numbers) {
  const order = numbers.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const ranks = new Array(numbers.length);
  for (let start = 0; start < order.length; ) {
    let end = start;
    while (end + 1 < order.length && order[end + 1].value === order[start].value) end += 1;
    const shared = (start + end) / 2 + 1;
    for (let place = start; place <= end; place += 1) ranks[order[place].index] = shared;
    start = end + 1;
  }
  return ranks;
}

// Pearson's r with a two-sided p-value from the t distribution.
export function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3) throw new Error("A correlation needs at least 3 rows with both values.");

  const meanX = mean(xs);
  const meanY = mean(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let index = 0; index < n; index += 1) {
    const dx = xs[index] - meanX;
    const dy = ys[index] - meanY;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) throw new Error("A correlation needs columns whose values change.");

  const r = clamp(sxy / Math.sqrt(sxx * syy), -1, 1);
  return { r, n, pValue: correlationPValue(r, n) };
}

// Spearman's rho: Pearson's r on the ranks, so it measures any steady rise or
// fall, not only a straight line, and shrugs off extreme values.
export function spearman(xs, ys) {
  return pearson(rank(xs), rank(ys));
}

function correlationPValue(r, n) {
  if (Math.abs(r) === 1) return 0;
  const t = r * Math.sqrt((n - 2) / (1 - r * r));
  return twoSidedTPValue(t, n - 2);
}

/*
 * Ordinary least squares: y = b0 + b1*x1 + ... + bk*xk.
 * `xColumns` is a list of predictor arrays, all as long as `ys`.
 */
export function linearRegression(ys, xColumns) {
  const n = ys.length;
  const k = xColumns.length;
  if (n < k + 2) throw new Error(`A regression with ${k} ${k === 1 ? "predictor" : "predictors"} needs at least ${k + 2} complete rows.`);

  // Design matrix with a leading column of ones for the intercept.
  const X = ys.map((_, row) => [1, ...xColumns.map((column) => column[row])]);
  const XtX = multiply(transpose(X), X);
  const inverse = invert(XtX);
  if (!inverse) {
    throw new Error("These predictors move together too closely (or one never changes) to separate their effects.");
  }

  const XtY = transpose(X).map((column) => sum(column.map((value, row) => value * ys[row])));
  const coefficients = inverse.map((row) => sum(row.map((value, index) => value * XtY[index])));

  const fitted = X.map((row) => sum(row.map((value, index) => value * coefficients[index])));
  const residuals = ys.map((y, row) => y - fitted[row]);
  const sse = sum(residuals.map((residual) => residual * residual));
  const average = mean(ys);
  const sst = sum(ys.map((y) => (y - average) ** 2));

  const df = n - k - 1;
  const variance = sse / df;
  const rSquared = sst === 0 ? 0 : 1 - sse / sst;

  const terms = coefficients.map((estimate, index) => {
    const standardError = Math.sqrt(Math.max(variance * inverse[index][index], 0));
    const t = standardError === 0 ? (estimate === 0 ? 0 : Infinity) : estimate / standardError;
    return { estimate, standardError, t, pValue: Number.isFinite(t) ? twoSidedTPValue(t, df) : 0 };
  });

  const regressionSS = sst - sse;
  const fStatistic = k > 0 && sse > 0 ? regressionSS / k / (sse / df) : Infinity;

  return {
    n,
    intercept: terms[0],
    slopes: terms.slice(1),
    rSquared,
    adjustedRSquared: 1 - (1 - rSquared) * ((n - 1) / df),
    residualStandardError: Math.sqrt(variance),
    fStatistic,
    fPValue: Number.isFinite(fStatistic) ? 1 - fDistributionCdf(fStatistic, k, df) : 0,
  };
}

// The sample covariance matrix of a list of columns.
export function covarianceMatrix(columns) {
  const n = columns[0].length;
  const means = columns.map(mean);
  return columns.map((a, i) =>
    columns.map((b, j) => {
      let total = 0;
      for (let row = 0; row < n; row += 1) total += (a[row] - means[i]) * (b[row] - means[j]);
      return total / (n - 1);
    }),
  );
}

/*
 * Mahalanobis distance of every row from the center of the data. It measures
 * how unusual a row is once the columns' spread AND their relationships are
 * taken into account, so a hot day with heavy snow scores high even though
 * neither value is extreme alone. Squared distances follow a chi-square
 * distribution with one degree of freedom per column.
 */
export function mahalanobis(columns) {
  const n = columns[0].length;
  const means = columns.map(mean);
  const inverse = invert(covarianceMatrix(columns));
  if (!inverse) return null;

  return Array.from({ length: n }, (_, row) => {
    const centered = columns.map((column, index) => column[row] - means[index]);
    const pulled = inverse.map((line) => sum(line.map((value, index) => value * centered[index])));
    // Each column's share of the distance, used to explain the result.
    const shares = centered.map((value, index) => value * pulled[index]);
    const squared = sum(shares);
    return { squared, pValue: 1 - chiSquareCdf(squared, columns.length), shares };
  });
}

/*
 * Principal component analysis on standardized columns. It finds the
 * directions along which rows differ the most, so many columns can be shown
 * in three dimensions while keeping as much of their variety as possible.
 */
export function principalComponents(columns, keep = 3) {
  const n = columns[0].length;
  if (n < 3) throw new Error("A projection needs at least 3 complete rows.");

  const means = columns.map(mean);
  const sds = columns.map(standardDeviation);
  const usable = sds.map((sd) => sd > 0);
  if (!usable.some(Boolean)) throw new Error("None of these columns change, so there is nothing to project.");

  const standardized = columns.map((column, index) =>
    usable[index] ? column.map((value) => (value - means[index]) / sds[index]) : column.map(() => 0),
  );
  const { values, vectors } = symmetricEigen(covarianceMatrix(standardized));

  const total = sum(values.filter((value) => value > 0));
  const count = Math.min(keep, columns.length);
  const components = Array.from({ length: count }, (_, index) => {
    const vector = vectors[index];
    // A component and its mirror image are the same; pick the sign where the
    // largest loading is positive so results don't flip between runs.
    const largest = vector.reduce((best, value) => (Math.abs(value) > Math.abs(best) ? value : best), 0);
    const loadings = largest < 0 ? vector.map((value) => -value) : vector;
    return { loadings, explained: total ? Math.max(values[index], 0) / total : 0 };
  });

  const scores = Array.from({ length: n }, (_, row) =>
    components.map(({ loadings }) => sum(loadings.map((weight, index) => weight * standardized[index][row]))),
  );

  return { components, scores };
}

// Eigenvalues and eigenvectors of a symmetric matrix by Jacobi rotations,
// largest eigenvalue first. Plenty fast for a few dozen columns.
export function symmetricEigen(matrix) {
  const size = matrix.length;
  const a = matrix.map((row) => [...row]);
  const v = identity(size);

  for (let sweep = 0; sweep < 100; sweep += 1) {
    let offDiagonal = 0;
    for (let i = 0; i < size; i += 1) for (let j = i + 1; j < size; j += 1) offDiagonal += a[i][j] ** 2;
    if (offDiagonal < 1e-20) break;

    for (let p = 0; p < size; p += 1) {
      for (let q = p + 1; q < size; q += 1) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;

        for (let k = 0; k < size; k += 1) {
          const akp = a[k][p];
          const akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < size; k += 1) {
          const apk = a[p][k];
          const aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < size; k += 1) {
          const vkp = v[k][p];
          const vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }

  return Array.from({ length: size }, (_, index) => ({ value: a[index][index], vector: v.map((row) => row[index]) }))
    .sort((x, y) => y.value - x.value)
    .reduce((result, { value, vector }) => ({ values: [...result.values, value], vectors: [...result.vectors, vector] }), {
      values: [],
      vectors: [],
    });
}

/* Distributions */

export function twoSidedTPValue(t, df) {
  if (!Number.isFinite(t)) return 0;
  return clamp(regularizedBeta(df / (df + t * t), df / 2, 0.5), 0, 1);
}

export function fDistributionCdf(f, d1, d2) {
  if (f <= 0) return 0;
  return regularizedBeta((d1 * f) / (d1 * f + d2), d1 / 2, d2 / 2);
}

export function chiSquareCdf(x, k) {
  if (x <= 0) return 0;
  return regularizedGammaP(k / 2, x / 2);
}

function logGamma(x) {
  // Lanczos approximation, accurate to about 15 digits.
  const g = 7;
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const shifted = x - 1;
  let total = c[0];
  for (let index = 1; index < g + 2; index += 1) total += c[index] / (shifted + index);
  const t = shifted + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (shifted + 0.5) * Math.log(t) - t + Math.log(total);
}

// I_x(a, b), by the continued fraction in Numerical Recipes.
function regularizedBeta(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return (front * betaFraction(x, a, b)) / a;
  return 1 - (front * betaFraction(1 - x, b, a)) / b;
}

function betaFraction(x, a, b) {
  const tiny = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let result = d;

  for (let m = 1; m <= 300; m += 1) {
    const m2 = 2 * m;
    let step = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + step * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + step / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    result *= d * c;

    step = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + step * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + step / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const change = d * c;
    result *= change;
    if (Math.abs(change - 1) < 1e-14) break;
  }
  return result;
}

// P(a, x), by a series for small x and a continued fraction otherwise.
function regularizedGammaP(a, x) {
  if (x < a + 1) {
    let term = 1 / a;
    let total = term;
    for (let n = 1; n < 500; n += 1) {
      term *= x / (a + n);
      total += term;
      if (Math.abs(term) < Math.abs(total) * 1e-15) break;
    }
    return clamp(total * Math.exp(-x + a * Math.log(x) - logGamma(a)), 0, 1);
  }

  const tiny = 1e-300;
  let b = x + 1 - a;
  let c = 1 / tiny;
  let d = 1 / b;
  let result = d;
  for (let n = 1; n < 500; n += 1) {
    const an = -n * (n - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const change = d * c;
    result *= change;
    if (Math.abs(change - 1) < 1e-15) break;
  }
  return clamp(1 - Math.exp(-x + a * Math.log(x) - logGamma(a)) * result, 0, 1);
}

/* Small matrix helpers */

function transpose(matrix) {
  return matrix[0].map((_, column) => matrix.map((row) => row[column]));
}

function multiply(a, b) {
  return a.map((row) => b[0].map((_, column) => sum(row.map((value, index) => value * b[index][column]))));
}

function identity(size) {
  return Array.from({ length: size }, (_, i) => Array.from({ length: size }, (_, j) => (i === j ? 1 : 0)));
}

// Gauss-Jordan elimination with partial pivoting. Returns null when the
// matrix can't be inverted (a column is constant or a copy of others).
export function invert(matrix) {
  const size = matrix.length;
  const scale = Math.max(...matrix.map((row) => Math.max(...row.map(Math.abs))), 1e-300);
  const work = matrix.map((row, i) => [...row, ...identity(size)[i]]);

  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(work[row][column]) > Math.abs(work[pivot][column])) pivot = row;
    }
    if (Math.abs(work[pivot][column]) < scale * 1e-12) return null;
    [work[column], work[pivot]] = [work[pivot], work[column]];

    const divisor = work[column][column];
    work[column] = work[column].map((value) => value / divisor);
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = work[row][column];
      if (factor !== 0) work[row] = work[row].map((value, index) => value - factor * work[column][index]);
    }
  }
  return work.map((row) => row.slice(size));
}

function clamp(value, low, high) {
  return Math.min(Math.max(value, low), high);
}
