import { GoogleGenAI } from '@google/genai';

export type AiTaskType =
  | 'draft_listing'
  | 'improve_description'
  | 'translate'
  | 'draft_application'
  | 'seller_advice'
  | 'find_provider'
  | 'business_ideas';

export const AI_MODEL_ID = 'gemini-helium';

const TASK_INSTRUCTIONS: Record<AiTaskType, string> = {
  draft_listing:
    'Tu es un expert en rédaction commerciale pour une marketplace internationale de services. Rédige une annonce claire, professionnelle et structurée (Titre accrocheur, Description orientée valeur, Livrables inclus, Délai recommandé, Conditions).',
  improve_description:
    'Améliore le texte fourni pour le rendre plus professionnel, crédible, clair et persuasif tout en restant factuel (sans inventer de faux diplômes ni de fausses statistiques).',
  translate:
    'Traduis fidèlement le texte fourni dans la langue cible demandée en conservant le ton professionnel et la structure.',
  draft_application:
    'Rédige une candidature professionnelle, concise et convaincante pour répondre à une mission freelance. Structure : accroche, approche proposée, livrables, question pertinente de clarification.',
  seller_advice:
    'Donne des conseils concrets et actionnables pour aider un vendeur/freelance à mieux positionner ses services, optimiser ses tarifs et améliorer sa satisfaction client.',
  find_provider:
    'Aide le client à clarifier son besoin pour trouver le bon prestataire : type de profil recommandé, compétences clés à vérifier, questions d’entretien et critères de réussite.',
  business_ideas:
    'Propose des idées concrètes de services professionnels ou produits numériques vendables sur une plateforme internationale, avec public cible, livrable principal et fourchette tarifaire indicative.',
};

export interface AiRunResult {
  ok: boolean;
  status: number;
  error?: string;
  code?: string;
  text?: string;
  model?: string;
  inputChars?: number;
  outputChars?: number;
}

export async function runMoneyflowAiTask(params: {
  taskType: AiTaskType;
  prompt: string;
  targetLanguage?: string;
  uiLanguage?: string;
}): Promise<AiRunResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      code: 'AI_UNCONFIGURED',
      error:
        'L’assistant IA n’est pas encore configuré sur ce serveur (variable serveur GEMINI_API_KEY absente). Aucune réponse simulée n’est générée.',
    };
  }

  const prompt = params.prompt.trim().slice(0, 4000);
  if (prompt.length < 5) {
    return {
      ok: false,
      status: 400,
      code: 'PROMPT_TOO_SHORT',
      error: 'Veuillez saisir une demande d’au moins 5 caractères.',
    };
  }

  const langHint =
    params.taskType === 'translate' && params.targetLanguage
      ? `Langue cible obligatoire : ${params.targetLanguage}.`
      : `Réponds dans la langue : ${params.uiLanguage || 'fr'}.`;

  const systemInstruction = `${TASK_INSTRUCTIONS[params.taskType]} ${langHint} Sois clair, structuré, honnête et sans remplissage inutile.`;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    const interaction = await ai.interactions.create({
      model: AI_MODEL_ID,
      input: prompt,
      system_instruction: systemInstruction,
      store: false,
    });
    const text = (interaction.output_text ?? '').trim();
    if (!text) {
      return {
        ok: false,
        status: 502,
        code: 'AI_EMPTY_RESPONSE',
        error: 'Le service IA a renvoyé une réponse vide. Veuillez réessayer.',
      };
    }
    return {
      ok: true,
      status: 200,
      text,
      model: AI_MODEL_ID,
      inputChars: prompt.length + systemInstruction.length,
      outputChars: text.length,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur fournisseur IA';
    return {
      ok: false,
      status: 502,
      code: 'AI_PROVIDER_ERROR',
      error: `Impossible de contacter le service IA : ${message.slice(0, 220)}`,
    };
  }
}

export function isAiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}
