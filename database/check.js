'use strict'

// Accept both an existing Phase 8 database and a fresh local setup.
const required = {
  customers:'id full_name email phone password_hash address city is_verified',
  restaurants:'id owner_name restaurant_name cover_image email is_active is_approved is_verified',
  admins:'id username password_hash email',
  ngos:'id ngo_name is_approved is_verified city',
  menu_categories:'restaurant_id archived name',
  menu_items:'id restaurant_id category_id name price photo image is_available archived',
  coupons:'code min_order discount_type discount_value',
  orders:'customer_id restaurant_id order_status final_amount request_id',
  order_items:'order_id menu_item_id item_name subtotal',
  food_donations:'customer_id restaurant_id ngo_id donation_key accepted_at picked_up_at completed_at cancelled_by',
  web_sessions:'sid sess expire',
  partner_reviews:'admin_id role partner_id decision'
}
async function check(db) {
  const {rows} = await db.query(`
    SELECT table_name,column_name FROM information_schema.columns
    WHERE table_schema='foodhub_demo'`)
  const available = new Set(rows.map(row=> row.table_name+'.'+row.column_name))
  for (const [table,names] of Object.entries(required)) {
    for(const name of names.split(' ')){
      if(!available.has(table+'.'+name)){
        throw Error('Missing foodhub_demo.'+table+'.'+name+'. Check .env and the setup section of README.md.')
      }
    }
  }
  return Object.keys(required).length
}
module.exports=check
