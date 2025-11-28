import { Journey } from '../types';

const API_BASE_URL = 'https://v6.db.transport.rest';

export interface JourneyResponse {
  journeys: Journey[];
}

export const fetchJourneys = async (fromId: string, toId: string): Promise<Journey[]> => {
  try {
    const response = await fetch(`${API_BASE_URL}/journeys?from=${fromId}&to=${toId}&results=5`);
    console.log('API Response:', response);
    
    const dataJourney = await response.json();
    console.log('API Response Data:', dataJourney);

    if (!response.ok) {
      throw new Error(`Journey fetch failed: ${response.statusText}`);
    }

    const data = await response.json();
    return data.journeys || [];
  } catch (error) {
    console.error("Error fetching journeys:", error);
    throw error;
  }
};
