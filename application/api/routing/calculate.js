({
  access: 'public',

  parameters: {
    origin: { lat: 'number', lng: 'number' },
    destination: { lat: 'number', lng: 'number' },
    mock: '?boolean',
  },

  method: async ({ origin, destination, mock = false }) => {
    const routesUrl = 'https://routes.googleapis.com/directions/v2:computeRoutes';
    const mockPolyline =
      'g~{`H_~w`@c@v@e@t@m@p@y@l@i@d@c@Z_@RWHNDHBL@L?`@E`@I^K\\O`@Q^S\\UZW^W`@[b@]`@a@d@c@f@e@h@g@j@i@l@k@n@m@p@';

    const isValidPoint = (point) =>
      point &&
      typeof point.lat === 'number' &&
      typeof point.lng === 'number' &&
      Number.isFinite(point.lat) &&
      Number.isFinite(point.lng) &&
      point.lat >= -90 &&
      point.lat <= 90 &&
      point.lng >= -180 &&
      point.lng <= 180;

    const parseDurationSeconds = (durationStr) => {
      if (typeof durationStr !== 'string') return null;
      const seconds = Number.parseFloat(durationStr.replace(/s$/, ''));
      return Number.isFinite(seconds) ? Math.round(seconds) : null;
    };

    if (!isValidPoint(origin)) return new DomainError('EORIGIN');
    if (!isValidPoint(destination)) return new DomainError('EDEST');

    const apiKey = process.env.GOOGLE_ROUTES_API_KEY;
    const useMock = Boolean(mock) || !apiKey;

    let data;

    if (useMock) {
      const latDiff = Math.abs(destination.lat - origin.lat);
      const lngDiff = Math.abs(destination.lng - origin.lng);
      const approxKm = Math.max(1.2, Number(((latDiff + lngDiff) * 85).toFixed(2)));
      const distanceMeters = Math.round(approxKm * 1000);
      const durationSeconds = Math.max(180, Math.round((approxKm / 32) * 3600));

      data = {
        routes: [
          {
            distanceMeters,
            duration: `${durationSeconds}s`,
            polyline: {
              encodedPolyline: mockPolyline,
            },
          },
        ],
      };
    } else {
      const response = await fetch(routesUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline',
        },
        body: JSON.stringify({
          origin: {
            location: {
              latLng: { latitude: origin.lat, longitude: origin.lng },
            },
          },
          destination: {
            location: {
              latLng: { latitude: destination.lat, longitude: destination.lng },
            },
          },
          travelMode: 'DRIVE',
          routingPreference: 'TRAFFIC_AWARE',
          polylineQuality: 'OVERVIEW',
        }),
      });

      if (!response.ok) {
        throw new Error(`Routes API failed with status ${response.status}`);
      }

      data = await response.json();
    }

    const route = data.routes?.[0];
    if (!route) return new DomainError('ENOROUTE');

    const distanceMeters = route.distanceMeters ?? 0;
    const distanceKm = Number((distanceMeters / 1000).toFixed(2));
    const durationSeconds = parseDurationSeconds(route.duration) ?? 0;
    const estimatedCostEur = Number((15 + distanceKm * 1.25).toFixed(2));

    return {
      source: useMock ? 'mock' : 'google_routes_api',
      origin,
      destination,
      travelMode: 'DRIVE',
      distanceMeters,
      distanceKm,
      durationSeconds,
      encodedPolyline: route.polyline?.encodedPolyline ?? '',
      estimatedCostEur,
    };
  },

  returns: {
    source: 'string',
    origin: { lat: 'number', lng: 'number' },
    destination: { lat: 'number', lng: 'number' },
    travelMode: 'string',
    distanceMeters: 'number',
    distanceKm: 'number',
    durationSeconds: 'number',
    encodedPolyline: 'string',
    estimatedCostEur: 'number',
  },

  errors: {
    EORIGIN: 'Invalid origin coordinates: expected { lat, lng } within valid ranges',
    EDEST: 'Invalid destination coordinates: expected { lat, lng } within valid ranges',
    ENOROUTE: 'No driving route found between origin and destination',
  },
});