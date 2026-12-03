import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://kxkpgpmmijhsvnsxfkac.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt4a3BncG1taWpoc3Zuc3hma2FjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyNDcwNzgsImV4cCI6MjExMTgyMzA3OH0.cGGU6-QarzA1feCy07Fc26kmWbBsNeBh5OIjbeIJKOU';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);