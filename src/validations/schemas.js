const { z } = require('zod');

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters')
});

const companySettingsSchema = z.object({
  company_name: z.string().min(2, 'Company name must be at least 2 characters').optional().or(z.literal('')),
  website: z.string().nullable().optional().or(z.literal('')),
  email: z.string().email('Invalid email address').nullable().optional().or(z.literal('')),
  phone: z.string().nullable().optional().or(z.literal('')),
  logo: z.string().nullable().optional().or(z.literal('')),
  facebook_page_id: z.string().nullable().optional().or(z.literal('')),
  facebook_access_token: z.string().nullable().optional().or(z.literal('')),
  whatsapp_auto_reply_enabled: z.boolean().optional(),
  whatsapp_phone_number_id: z.string().nullable().optional().or(z.literal('')),
  whatsapp_access_token: z.string().nullable().optional().or(z.literal('')),
  whatsapp_template_name: z.string().nullable().optional().or(z.literal('')),
  whatsapp_template_language: z.string().nullable().optional().or(z.literal('')),
  whatsapp_welcome_message: z.string().nullable().optional().or(z.literal('')),
  whatsapp_default_country_code: z.string().nullable().optional().or(z.literal('')),
  whatsapp_lead_forward_enabled: z.boolean().optional(),
  whatsapp_lead_forward_numbers: z.string().nullable().optional().or(z.literal('')),
  whatsapp_lead_forward_template_name: z.string().nullable().optional().or(z.literal('')),
  telegram_lead_forward_enabled: z.boolean().optional(),
  telegram_bot_token: z.string().nullable().optional().or(z.literal('')),
  telegram_chat_ids: z.string().nullable().optional().or(z.literal('')),
  voip_provider: z.enum(['freeswitch', 'asterisk', 'custom_webhook']).optional(),
  voip_server_url: z.string().nullable().optional().or(z.literal('')),
  voip_api_key: z.string().nullable().optional().or(z.literal('')),
  voip_webhook_secret: z.string().nullable().optional().or(z.literal('')),
  voip_did_number: z.string().nullable().optional().or(z.literal('')),
  voip_dialplan_context: z.string().nullable().optional().or(z.literal(''))
});

const userProfileSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  phone: z.string().nullable().optional().or(z.literal('')),
  password: z.string().min(6, 'Password must be at least 6 characters').optional().or(z.literal('')),
  avatar: z.string().nullable().optional().or(z.literal(''))
});

const createLeadSchema = z.object({
  first_name: z.string().min(1, 'First name is required'),
  last_name: z.string().optional(),
  email: z.string().email('Invalid email address').optional().or(z.literal('')),
  phone: z.string().optional().or(z.literal('')),
  subject: z.string().optional().or(z.literal('')),
  message: z.string().optional().or(z.literal('')),
  source: z.string().optional().default('Manual'),
  status: z.string().optional().default('New'),
  priority: z.enum(['Low', 'Medium', 'High']).optional().default('Medium'),
  assigned_to: z.number().int().optional().nullable(),
  lead_score: z.number().int().min(0).max(100).optional().default(0),
  follow_up_date: z.string().datetime().optional().nullable().or(z.literal(''))
});

// Use a dedicated update schema that strips defaults, so partial updates
// (e.g. only changing follow_up_date) don't accidentally overwrite other
// fields with their default values (e.g. status → 'New').
const updateLeadSchema = z.object({
  first_name: z.string().min(1, 'First name is required').optional(),
  last_name: z.string().optional(),
  email: z.string().email('Invalid email address').optional().or(z.literal('')),
  phone: z.string().optional().or(z.literal('')),
  subject: z.string().optional().or(z.literal('')),
  message: z.string().optional().or(z.literal('')),
  source: z.string().optional(),
  status: z.string().optional(),
  priority: z.enum(['Low', 'Medium', 'High']).optional(),
  assigned_to: z.number().int().optional().nullable(),
  lead_score: z.number().int().min(0).max(100).optional(),
  follow_up_date: z.string().datetime().optional().nullable().or(z.literal(''))
});

const createTaskSchema = z.object({
  title: z.string().min(1, 'Task title is required'),
  description: z.string().optional().or(z.literal('')),
  due_date: z.string().refine((val) => !isNaN(Date.parse(val)), {
    message: 'Invalid date format'
  }),
  assigned_to: z.number().int('Assigned user must be selected'),
  status: z.enum(['Pending', 'Completed']).optional().default('Pending'),
  lead_id: z.number().int().optional().nullable()
});

const createUserSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.enum(['company_admin', 'staff']),
  phone: z.string().optional().or(z.literal('')),
  status: z.enum(['active', 'inactive']).optional().default('active')
});

const socialAccountSchema = z.object({
  platform: z.enum(['facebook', 'instagram', 'youtube']),
  external_account_id: z.string().min(1, 'Account / Page / Channel ID is required'),
  account_name: z.string().optional().or(z.literal('')),
  account_handle: z.string().optional().or(z.literal('')),
  access_token: z.string().optional().nullable().or(z.literal('')),
  refresh_token: z.string().optional().nullable().or(z.literal('')),
  api_key: z.string().optional().nullable().or(z.literal('')),
  is_active: z.boolean().optional().default(true),
  company_id: z.number().int().optional()
});

module.exports = {
  loginSchema,
  companySettingsSchema,
  userProfileSchema,
  createLeadSchema,
  updateLeadSchema,
  createTaskSchema,
  createUserSchema,
  socialAccountSchema
};
