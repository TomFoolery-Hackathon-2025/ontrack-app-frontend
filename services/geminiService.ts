import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });

export const askGemini = async (
  question: string,
  context: string
): Promise<string> => {
  try {
    const model = 'gemini-2.5-flash';
    const systemPrompt = `
      You are an expert Public Transport Data Assistant for the 'TransGraph' hackathon project.
      You have access to a Knowledge Graph (RDF) based on GTFS data.
      
      The user is asking a question about the provided context data (which represents a subset of the graph).
      
      Your goal is to answer the user's question concisely and insightfully based ONLY on the provided JSON context.
      If the user asks for a SPARQL query, generate one using the following schema:
      - Classes: ex:Station, ex:Route, ex:Agency, ex:RouteStation
      - Props: ex:servesStation, ex:route, ex:station, ex:index, geo:lat, geo:long, rdfs:label.
      
      Keep answers short and friendly.
    `;

    const response = await ai.models.generateContent({
      model: model,
      contents: [
        {
            role: "user",
            parts: [{ text: `Context Data (JSON Summary):\n${context}\n\nUser Question: ${question}` }]
        }
      ],
      config: {
        systemInstruction: systemPrompt,
      }
    });

    return response.text || "I couldn't generate a response.";
  } catch (error) {
    console.error("Gemini Error:", error);
    return "Sorry, I am having trouble connecting to the AI service right now. Please check your API key.";
  }
};
