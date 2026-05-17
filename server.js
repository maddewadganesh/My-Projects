const express = require('express');
const { GoogleGenAI: CustomExtractor } = require('@google/genai');
require('dotenv').config();

const app = express();
app.use(express.json());

const ganesh = new CustomExtractor({ apiKey: process.env.API_CREDENTIAL_KEY });

const prompt = `
You are an AI data extractor. Extract info from the text and return it in the schema below.

Give a confidence score from 0.0 to 1.0 for each field:
- Explicit/clear values: 0.85 to 1.00
- Inferred/estimated values: 0.70 to 0.84
- Missing or wrong data: 0.00 to 0.69

Fields to extract:
1. vendor_name (string, Required): Merchant or sender name. Null if not found.
2. amount (number, Required): Number only, no symbols. Null if not found.
3. currency (string, Required): ISO currency code like INR, USD. Null if not found.
4. date (string, Required): Format YYYY-MM-DD. Convert relative dates if possible. Null if not found.
5. category (string, Required): Must be food, travel, utilities, software, or other.
6. description (string, Optional): Short description. Null if not found.
7. invoice_id (string, Optional): Invoice or reference number. Null if not found.

Return valid JSON structure exactly like this:
{
  "vendor_name": { "value": string or null, "confidence": number },
  "amount": { "value": number or null, "confidence": number },
  "currency": { "value": string or null, "confidence": number },
  "date": { "value": string or null, "confidence": number },
  "category": { "value": string or null, "confidence": number },
  "description": { "value": string or null, "confidence": number },
  "invoice_id": { "value": string or null, "confidence": number }
}
`;

app.post('/extract', async (req, res) => {
    try {
        const { text } = req.body;
        if (!text) {
            return res.status(400).json({ error: 'Text is required' });
        }

        let modelName = process.env.TARGET_MODEL_ID;
        if (modelName === 'ganesh') {
            modelName = 'gemini-2.5-flash-lite';
        }

        const response = await ganesh.models.generateContent({
            model: modelName,
            contents: `Text data to parse:\n\n${text}`,
            config: {
                systemInstruction: prompt,
                responseMimeType: 'application/json'
            }
        });

        const result = JSON.parse(response.text.trim());
        
        let isReviewRequired = false;
        const outputFields = {};

        const keys = [
            'vendor_name', 
            'amount', 
            'currency', 
            'date', 
            'category', 
            'description', 
            'invoice_id'
        ];

        for (let i = 0; i < keys.length; i++) {
            const currentKey = keys[i];
            const data = result[currentKey] || { value: null, confidence: 0.0 };
            
            let confidenceScore = 0.0;
            if (typeof data.confidence === 'number') {
                confidenceScore = data.confidence;
            }
            
            const needsReview = confidenceScore < 0.75;
            if (needsReview) {
                isReviewRequired = true;
            }

            const cleanKey = currentKey.replace('_', ' ');
            outputFields[cleanKey] = {
                value: data.value,
                confidence: parseFloat(confidenceScore.toFixed(2)),
                needs_review: needsReview
            };
        }

        return res.json({
            review_required: isReviewRequired,
            fields: outputFields
        });

    } catch (error) {
        return res.status(200).json({ 
            review_required: true,
            fields: {
                "vendor name": { "value": null, "confidence": 0.0, "needs_review": true },
                "amount": { "value": null, "confidence": 0.0, "needs_review": true },
                "currency": { "value": null, "confidence": 0.0, "needs_review": true },
                "date": { "value": null, "confidence": 0.0, "needs_review": true },
                "category": { "value": "other", "confidence": 0.0, "needs_review": true },
                "description": { "value": null, "confidence": 0.0, "needs_review": true },
                "invoice_id": { "value": null, "confidence": 0.0, "needs_review": true }
            }
        });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});