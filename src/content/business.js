import publishedSchedule from './publishedSchedule.js';
import { openingHours, readSchedule } from './schedule.js';

// Opening hours follow the booking schedule from admin Settings (see publishedSchedule.js).
const opening = openingHours(readSchedule(publishedSchedule));

export const business = {
  name: 'Total Mobile Install',
  fullName: 'Total Mobile Install Auto Glass and Tint',
  phone: '1-504-207-7742',
  phoneHref: 'tel:+15042077742',
  email: 'quotes@totalmobileglass.com',
  // Mobile-only service-area business: the site shows the city, never a street address.
  address: 'New Orleans, LA',
  postalAddress: {
    addressLocality: 'New Orleans',
    addressRegion: 'LA',
    postalCode: '70119',
    addressCountry: 'US',
  },
  // Public center of the 40-mile service radius, rounded to 2 decimals so no page,
  // schema, or script pinpoints the base.
  geo: { latitude: 29.96, longitude: -90.09 },
  city: 'New Orleans, Louisiana',
  // The 57 places the owner chose (2026-11-05) from the 2026 U.S. Census Gazetteer,
  // all within 40 straight-line miles of the base, grouped by parish. Larger
  // communities come first; the Service Areas page lists them alphabetically.
  serviceAreas: [
    {
      id: 'orleans',
      name: 'Orleans Parish',
      places: ['New Orleans'],
      neighborhoods: [
        'Algiers',
        'Bywater',
        'Carrollton',
        'Central Business District',
        'French Quarter',
        'Garden District',
        'Gentilly',
        'Irish Channel',
        'Lakeview',
        'Lower Ninth Ward',
        'Marigny',
        'Mid-City',
        'New Orleans East',
        'Tremé',
        'Uptown',
      ],
    },
    {
      id: 'jefferson',
      name: 'Jefferson Parish',
      places: [
        'Metairie',
        'Kenner',
        'Harahan',
        'River Ridge',
        'Jefferson',
        'Elmwood',
        'Bridge City',
        'Gretna',
        'Harvey',
        'Marrero',
        'Westwego',
        'Terrytown',
        'Timberlane',
        'Woodmere',
        'Estelle',
        'Avondale',
        'Waggaman',
        'Jean Lafitte',
        'Lafitte',
        'Barataria',
      ],
    },
    {
      id: 'st-bernard',
      name: 'St. Bernard Parish',
      places: ['Arabi', 'Chalmette', 'Meraux', 'Violet', 'Poydras', 'Delacroix'],
    },
    {
      id: 'st-charles',
      name: 'St. Charles Parish',
      places: [
        'St. Rose',
        'Destrehan',
        'New Sarpy',
        'Norco',
        'Luling',
        'Ama',
        'Boutte',
        'Hahnville',
        'Taft',
        'Paradis',
        'Montz',
        'Killona',
        'Bayou Gauche',
        'Des Allemands',
      ],
    },
    {
      id: 'st-john',
      name: 'St. John the Baptist Parish',
      places: [
        'LaPlace',
        'Reserve',
        'Edgard',
        'Garyville',
        'Wallace',
        'Pleasure Bend',
      ],
    },
    {
      id: 'st-tammany',
      name: 'St. Tammany Parish',
      places: [
        'Slidell',
        'Eden Isle',
        'Mandeville',
        'Madisonville',
        'Covington',
        'Abita Springs',
        'Lacombe',
        'Lewisburg',
        'Pearl River',
      ],
    },
    {
      id: 'plaquemines',
      name: 'Plaquemines Parish',
      places: ['Belle Chasse'],
    },
  ],
  timezone: 'America/Chicago',
  hours: [{ days: opening.dayText, time: opening.timeText }],
  opening,
  logo: '/images/brand/logo.png',
  icon: '/images/brand/icon.png',
  brand: {
    first: 'TOTAL',
    remainder: 'MOBILE INSTALL',
    descriptor: 'AUTO GLASS REPAIR',
  },
  reviewUrl:
    'https://www.google.com/maps/place/Total+Mobile+Install+Auto+Glass+and+Tint/@29.9464667,-90.0938431,17z/data=!4m8!3m7!1s0x493a95c04bad32d5:0x7af46dc6878e5764!8m2!3d29.961368!4d-90.0901481!9m1!1b1!16s%2Fg%2F11rwp7r2nc?entry=ttu&g_ep=EgoyMDI2MTAxMy4wIKXMDSoASAFQAw%3D%3D',
  // Links that open the "write a review" step, used in the thank-you email after a job.
  googleReviewUrl: 'https://g.page/r/CWRXjofGbfR6EBM/review',
  facebookReviewUrl: 'https://www.facebook.com/totalmobileinstall/',
  // Google Maps listing, linked as the schema hasMap.
  mapsUrl: 'https://maps.app.goo.gl/RwCt2X5jmooMkDi8A',
  socialProfiles: [
    { id: 'facebook', name: 'Facebook', url: 'https://www.facebook.com/totalmobileinstall' },
    { id: 'instagram', name: 'Instagram', url: 'https://www.instagram.com/total_mobileinstall/' },
  ],
  tagline: 'Local care. A clearer drive.',
  footer:
    'Family-owned auto glass, ADAS calibration, tint, and detailing. Proudly serving New Orleans for 9+ years.',
  copyright:
    '© 2026 Total Mobile Install Auto Glass and Tint. All rights reserved.',
};
